"""Reglas de negocio de la facturación (E5-1). Ver BUSINESS_PROCESSES.md P5.

La factura se emite en la DIAN (ZËO) o se hace la cuenta de cobro (JB) por fuera; aquí se REGISTRA: número, fecha
de emisión, subtotal. El sistema calcula IVA, total, vencimiento y retenciones esperadas (RF-04).

Reglas confirmadas por el cliente, cada una en su función:
  - D-18: plazo de pago por defecto si el cliente no tiene plazo (30 días) → `DIAS_PAGO_POR_DEFECTO`, `plazo_de_pago()`
  - D-15: ZËO factura con IVA; JB emite cuenta de cobro sin IVA         → `tipo_de_documento()`, `calcular_iva()`
Regla que depende de una pregunta abierta, aislada en su función:
  - P-07: retenciones esperadas (base mínima, a quién se aplican)  → `retenciones_esperadas()`

Un documento puede cubrir varios trabajos del mismo cliente (D-26): `DocumentoCobroProyecto` dice qué parte del
subtotal es de cada proyecto. Lo facturado de un proyecto siempre se suma desde ese reparto.
"""

import datetime
import re
from decimal import ROUND_HALF_UP, Decimal

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q, Sum

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import ParametroNoEncontrado, parametro_vigente
from apps.core import dian
from apps.core.formato import pesos
from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.proyectos.services import ErrorProyecto, guardar_proyecto, registrar_al_cambiar_valor, registrar_al_cancelar
from apps.terceros.models import Cliente, TipoDocumento
from apps.terceros.services import DocumentoInvalido, calcular_dv_nit, normalizar_nombre, validar_documento

from .models import DocumentoCobro, DocumentoCobroProyecto

CERO = Decimal("0.00")
CENTAVO = Decimal("0.01")

# D-18: confirmado por el cliente (7-dic-2026).
DIAS_PAGO_POR_DEFECTO = 30

# D-37: desde la fecha de corte, una cuenta de cobro no puede repetir número (ni con confirmación).
# TODO(P-71): poner la fecha de corte cuando el cliente la confirme. Vacía = se permite con confirmación.
FECHA_CORTE_NUMERACION: datetime.date | None = None


class ErrorFacturacion(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


class NumeroRepetido(ErrorFacturacion):
    """La cuenta de cobro repite un número ya registrado: se puede guardar si la persona lo confirma (B-2)."""

    codigo = "numero_repetido"


def redondear(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


# --- Reglas de plazo, tipo e impuestos -----------------------------------------------------------------------------


def plazo_de_pago(cliente) -> int:
    """Días para pagar: el plazo del cliente; si no tiene, el de por defecto (D-18)."""
    return cliente.dias_pago if cliente.dias_pago is not None else DIAS_PAGO_POR_DEFECTO


def tipo_de_documento(empresa: Empresa) -> str:
    """Empresa responsable de IVA (ZËO) → factura electrónica; si no (JB) → cuenta de cobro (D-15)."""
    return DocumentoCobro.Tipo.FACTURA if empresa.responsable_iva else DocumentoCobro.Tipo.CUENTA_COBRO


def calcular_iva(empresa: Empresa, subtotal: Decimal, fecha: datetime.date) -> Decimal:
    """IVA = % vigente × subtotal solo si la empresa es responsable de IVA (RF-51, D-15); si no, 0."""
    if not empresa.responsable_iva:
        return CERO
    return redondear(subtotal * parametro_vigente(ParametroTributario.Codigo.IVA, fecha).porcentaje)


def retenciones_esperadas(empresa: Empresa, subtotal: Decimal, fecha: datetime.date) -> tuple[Decimal, Decimal]:
    """(RTE FTE, RTE ICA) que se espera que el cliente descuente al pagar: % vigente × subtotal.

    TODO(P-07): falta confirmar la base mínima, si siempre se practican y si aplican a JB. Mientras tanto se calculan
    para las dos empresas sin base mínima; son solo una SUGERENCIA al registrar el pago (se pueden cambiar).
    """
    fte = parametro_vigente(ParametroTributario.Codigo.RTE_FTE, fecha).porcentaje
    ica = parametro_vigente(ParametroTributario.Codigo.RTE_ICA, fecha).porcentaje
    return redondear(subtotal * fte), redondear(subtotal * ica)


# --- Número --------------------------------------------------------------------------------------------------------

PREFIJO = {DocumentoCobro.Tipo.FACTURA: "ZEO", DocumentoCobro.Tipo.CUENTA_COBRO: "CC"}


def normalizar_numero(texto: str, tipo: str) -> str:
    """'zeo 124' → 'ZEO124'; '124' → 'ZEO124' (factura); '5' → 'CC005' (cuenta de cobro); 'cc-5' → 'CC005'."""
    limpio = re.sub(r"[\s.\-_/]", "", texto or "").upper()
    if not limpio:
        raise ErrorFacturacion("Escribe el número del documento.")
    coincide = re.fullmatch(r"([A-Z]*)(\d+)", limpio)
    if not coincide:
        return limpio[:30]
    letras, digitos = coincide.groups()
    letras = letras or PREFIJO[tipo]
    if letras == "CC":
        digitos = digitos.zfill(3)
    return f"{letras}{digitos}"[:30]


# --- Registrar y anular ------------------------------------------------------------------------------------------


def validar_reparto(proyecto: Proyecto, reparto: list[tuple[Proyecto, Decimal]]) -> list[tuple[Proyecto, Decimal]]:
    """Revisa el reparto de un documento entre varios trabajos (D-26) y lo devuelve con el principal primero.

    Todos los trabajos deben ser de la misma empresa y del mismo cliente que el principal, no estar cancelados, no
    repetirse y tener un valor mayor que cero. El principal tiene que estar en la lista.
    """
    vistos: set[int] = set()
    for otro, valor in reparto:
        if otro.pk in vistos:
            raise ErrorFacturacion(f"El trabajo «{otro}» está dos veces. Déjalo una sola vez.")
        vistos.add(otro.pk)
        if otro.empresa_id != proyecto.empresa_id or otro.cliente_id != proyecto.cliente_id:
            raise ErrorFacturacion(
                f"El trabajo «{otro}» es de otro cliente o de otra empresa. Un documento solo puede cubrir trabajos "
                "del mismo cliente y la misma empresa."
            )
        if otro.estado == Proyecto.Estado.CANCELADO:
            raise ErrorFacturacion(f"El trabajo «{otro}» está cancelado: no se le registran facturas.")
        if valor is None or valor <= 0:
            raise ErrorFacturacion(f"Escribe cuánto del documento corresponde a «{otro}» (mayor que cero).")
    if proyecto.pk not in vistos:
        raise ErrorFacturacion("El reparto debe incluir el trabajo principal del documento.")
    return sorted(reparto, key=lambda par: par[0].pk != proyecto.pk)


def revisar_numero(empresa: Empresa, tipo: str, numero: str, fecha_emision: datetime.date, confirmado: bool) -> None:
    """Un número de factura no se repite nunca (la DIAN lo garantiza). Una cuenta de cobro del histórico puede
    repetirlo (CC001, CC002… con clientes distintos, B-2) si la persona lo confirma; desde el corte, no (D-37)."""
    if not DocumentoCobro.objects.filter(empresa=empresa, tipo=tipo, numero=numero).exists():
        return
    if tipo == DocumentoCobro.Tipo.FACTURA:
        raise ErrorFacturacion(f"Ya hay una factura {numero} registrada. Revisa el número.")
    if FECHA_CORTE_NUMERACION is not None and fecha_emision >= FECHA_CORTE_NUMERACION:
        raise ErrorFacturacion(
            f"Ya hay una cuenta de cobro {numero}. Desde el {FECHA_CORTE_NUMERACION:%d/%m/%Y} cada cuenta de cobro "
            "lleva un número nuevo: usa el siguiente."
        )
    if not confirmado:
        raise NumeroRepetido(
            f"Ya hay una cuenta de cobro {numero} registrada. Si de verdad es otra con el mismo número, confirma "
            "para guardarla."
        )


@transaction.atomic
def registrar_documento(
    *,
    proyecto: Proyecto,
    numero: str,
    fecha_emision: datetime.date,
    usuario,
    subtotal: Decimal | None = None,
    reparto: list[tuple[Proyecto, Decimal]] | None = None,
    dias_pago: int | None = None,
    notas: str = "",
    cufe: str = "",
    confirmar_numero_repetido: bool = False,
    origen_importacion: str = "",
    iva_dian: Decimal | None = None,
    total_dian: Decimal | None = None,
) -> DocumentoCobro:
    """Registra la factura o cuenta de cobro de un proyecto. Un proyecto puede tener varios documentos (RF-52).

    Si el documento cubre varios trabajos del mismo cliente (D-26), `reparto` trae (proyecto, valor antes de IVA)
    de cada uno, incluido el principal, y el subtotal es la suma (lo calcula el servidor). Sin `reparto`, todo el
    subtotal es del proyecto principal. Números repetidos: ver `revisar_numero` (B-2, D-37).
    Si viene de la factura electrónica (E5-3): el CUFE no se repite y `iva_dian`/`total_dian` deben cuadrar con el
    cálculo dentro de las tolerancias de la DIAN; se guarda el IVA de la factura (`valores_dian`, P-83).
    """
    if proyecto.estado == Proyecto.Estado.CANCELADO:
        raise ErrorFacturacion("Este proyecto está cancelado: no se le registran facturas.")
    if reparto:
        reparto = validar_reparto(proyecto, [(p, redondear(v) if v is not None else v) for p, v in reparto])
        subtotal = sum((valor for _, valor in reparto), CERO)
    elif subtotal is None or subtotal <= 0:
        raise ErrorFacturacion("El valor antes de IVA debe ser mayor que cero.")
    else:
        subtotal = redondear(subtotal)
        reparto = [(proyecto, subtotal)]
    empresa = proyecto.empresa
    tipo = tipo_de_documento(empresa)
    numero = normalizar_numero(numero, tipo)
    revisar_numero(empresa, tipo, numero, fecha_emision, confirmar_numero_repetido)
    cufe = (cufe or "").strip()
    if cufe and DocumentoCobro.objects.filter(cufe=cufe).exists():
        raise ErrorFacturacion("Esa factura electrónica (mismo CUFE) ya está registrada.")
    iva = valores_dian(empresa, subtotal, fecha_emision, iva_dian, total_dian)
    plazo = dias_pago if dias_pago is not None else plazo_de_pago(proyecto.cliente)
    rte_fte, rte_ica = retenciones_esperadas(empresa, subtotal, fecha_emision)
    documento = DocumentoCobro.objects.create(
        empresa=empresa,
        proyecto=proyecto,
        tipo=tipo,
        numero=numero,
        fecha_emision=fecha_emision,
        dias_pago=plazo,
        fecha_vencimiento=fecha_emision + datetime.timedelta(days=plazo),
        subtotal=subtotal,
        valor_iva=iva,
        total=subtotal + iva,
        rte_fte_esperada=rte_fte,
        rte_ica_esperada=rte_ica,
        cufe=cufe,
        notas=notas,
        origen_importacion=origen_importacion,
        creado_por=usuario,
        actualizado_por=usuario,
    )
    DocumentoCobroProyecto.objects.bulk_create(
        DocumentoCobroProyecto(
            documento=documento, proyecto=p, valor=valor, creado_por=usuario, actualizado_por=usuario
        )
        for p, valor in reparto
    )
    return documento


# P-83 (aceptada por Andrés, 9-dic-2026): tolerancias del anexo técnico 1.9 de la DIAN (§5.2.1). No son tarifas de
# impuestos: dicen cuánto puede diferir la factura del cálculo por redondeo y la DIAN la sigue validando.
TOLERANCIA_IVA_DIAN = Decimal("5.00")  # §5.2.1.2: el IVA se puede aproximar a la decena de pesos (±5)
TOLERANCIA_TOTAL_DIAN = Decimal("2.00")  # §5.2.1.1: holgura en los valores monetarios (±2)


def valores_dian(empresa: Empresa, subtotal: Decimal, fecha: datetime.date, iva_dian, total_dian) -> Decimal:
    """RN-06b (D-38, P-83): manda la factura de la DIAN. Devuelve el IVA que se guarda.

    Sin valores de la DIAN se guarda el IVA calculado. Con ellos: si el IVA de la factura difiere del calculado en
    más de $5, o el total difiere de subtotal + IVA en más de $2, no se registra (no es redondeo: algo está mal).
    Dentro de la tolerancia se guarda el IVA de la factura, para que la cartera cobre lo mismo que dice la DIAN.
    """
    calculado = calcular_iva(empresa, subtotal, fecha)
    iva = calculado
    if iva_dian is not None:
        iva_dian = redondear(iva_dian)
        if abs(iva_dian - calculado) > TOLERANCIA_IVA_DIAN:
            raise ErrorFacturacion(
                f"El IVA de la factura de la DIAN ({pesos(iva_dian)}) no coincide con el que calcula la plataforma "
                f"({pesos(calculado)}): la diferencia pasa de los {pesos(TOLERANCIA_IVA_DIAN)} que permite la DIAN "
                "por redondeo. Revisa la factura antes de registrarla."
            )
        iva = iva_dian
    if total_dian is not None and abs(redondear(total_dian) - (subtotal + iva)) > TOLERANCIA_TOTAL_DIAN:
        raise ErrorFacturacion(
            f"El total de la factura de la DIAN ({pesos(total_dian)}) no coincide con el valor antes de IVA más el "
            f"IVA ({pesos(subtotal + iva)}). Revisa la factura antes de registrarla."
        )
    return iva


def facturado_del_proyecto(proyecto: Proyecto) -> Decimal:
    """Lo facturado (antes de IVA) a un proyecto: su parte de cada documento emitido (D-26)."""
    total = DocumentoCobroProyecto.objects.filter(
        proyecto=proyecto, documento__estado=DocumentoCobro.Estado.EMITIDO
    ).aggregate(t=Sum("valor"))["t"]
    return total or CERO


@registrar_al_cambiar_valor
def no_facturar_de_mas(proyecto: Proyecto, nuevo_valor: Decimal) -> None:
    """Una versión nueva de la cotización no puede dejar el trabajo por debajo de lo ya facturado (D-32)."""
    facturado = facturado_del_proyecto(proyecto)
    if nuevo_valor < facturado:
        raise ErrorProyecto(
            f"A este trabajo ya se le facturó {pesos(facturado)} antes de IVA y la nueva versión vale "
            f"{pesos(nuevo_valor)}. Anula o corrige primero la factura (nota crédito) o revisa el valor."
        )


@registrar_al_cancelar
def no_cancelar_con_facturas(proyecto: Proyecto) -> None:
    """Un trabajo con facturas vigentes no se cancela: primero se anula la factura (o se hace la nota crédito)."""
    if facturado_del_proyecto(proyecto) > 0:
        raise ErrorProyecto(
            "Este trabajo tiene facturas vigentes. Anula primero la factura (o registra la nota crédito) y luego "
            "cancélalo."
        )


def _solo_digitos(texto: str) -> str:
    return re.sub(r"\D", "", texto or "")


def revisar_factura_dian(contenido: bytes, nombre: str = "") -> dict:
    """Lee una factura electrónica (el .zip de la DIAN o el .xml suelto, E5-3) y la compara con la plataforma. No
    guarda nada. Ver `revisar_lectura`. Lanza `dian.ErrorArchivoDian` si el archivo no se puede leer."""
    return revisar_lectura(dian.leer_archivo(contenido, nombre))


def revisar_lectura(
    factura: dict,
    asignado: dict[int, Decimal] | None = None,
    hoy: datetime.date | None = None,
    crear_faltantes: bool = False,
) -> dict:
    """Compara una factura ya leída (`dian.leer_xml`) con la plataforma. No guarda nada.

    Devuelve lo leído (`factura`), lo que encontró en la plataforma (`plataforma`: empresa, cliente, trabajos
    sugeridos, IVA calculado y el que se registra) y por qué no se puede registrar todavía (`bloqueos`) o qué
    revisar (`avisos`). `asignado` (carga masiva): lo que otras facturas del mismo lote ya le asignaron a cada
    trabajo, para no sugerir dos veces el mismo saldo.

    `crear_faltantes` («Registrar facturas», D-41): el cliente que no está y el trabajo que falta no bloquean; se dice
    en `plataforma.crear` qué se creará al registrar (`registrar_lote_dian`).
    """
    hoy = hoy or datetime.date.today()
    bloqueos: list[str] = []
    avisos: list[str] = []
    plataforma: dict = {
        "empresa": None,
        "cliente": None,
        "proyectos": [],
        "numero": "",
        "ya_registrada": None,
        "iva_calculado": None,
        "iva_a_registrar": None,
        "total_calculado": None,
        "crear": None,
    }

    _revisar_origen(factura, bloqueos, avisos)

    nit_emisor = _solo_digitos(factura["emisor"]["nit"])
    empresas = Empresa.objects.filter(activo=True)
    empresa = next((e for e in empresas if nit_emisor and _solo_digitos(e.numero_documento) == nit_emisor), None)
    if empresa is None:
        bloqueos.append(
            f"La factura la emitió {factura['emisor']['nombre'] or 'otra empresa'} (NIT {nit_emisor}), "
            "no una empresa de la plataforma."
        )
    else:
        plataforma["empresa"] = empresa.codigo
        tipo = tipo_de_documento(empresa)
        if tipo != DocumentoCobro.Tipo.FACTURA:
            bloqueos.append(f"{empresa.codigo} no emite facturas electrónicas.")
        numero = normalizar_numero(factura["numero"], tipo)
        plataforma["numero"] = numero
        filtro = Q(empresa=empresa, tipo=tipo, numero=numero)
        if factura["cufe"]:
            filtro |= Q(cufe=factura["cufe"])
        repetida = DocumentoCobro.objects.filter(filtro).first()
        if repetida:
            plataforma["ya_registrada"] = {"id": repetida.pk, "numero": repetida.numero}
            bloqueos.append(f"La factura {repetida.numero} ya está registrada en la plataforma.")
        _revisar_valores(empresa, factura, plataforma, bloqueos, avisos)
        avisos.extend(avisos_resolucion(factura, hoy))

    nit_cliente = _solo_digitos(factura["cliente"]["nit"])
    cliente = Cliente.objects.filter(numero_documento=nit_cliente).first() if nit_cliente else None
    if cliente is None:
        nuevo = datos_cliente_nuevo(factura) if crear_faltantes and nit_cliente else None
        if nuevo is not None and not nuevo.get("error"):
            plataforma["crear"] = {"cliente": nuevo, "trabajo": True}
        elif nuevo is not None:
            bloqueos.append(nuevo["error"])
        else:
            bloqueos.append(
                f"El cliente {factura['cliente']['nombre']} (NIT {nit_cliente or 'sin NIT'}) no está en la "
                "plataforma. Créalo primero en Clientes con ese NIT."
            )
    else:
        plataforma["cliente"] = {"id": cliente.pk, "nombre": cliente.nombre}
        if empresa is not None:
            plataforma["proyectos"] = proyectos_para_factura(empresa, cliente, factura["subtotal"], asignado=asignado)
            if not plataforma["proyectos"] and crear_faltantes:
                plataforma["crear"] = {"cliente": None, "trabajo": True}
            elif not plataforma["proyectos"]:
                bloqueos.append(f"{cliente.nombre} no tiene trabajos de {empresa.codigo} para facturar.")
    return {"factura": factura, "plataforma": plataforma, "bloqueos": bloqueos, "avisos": avisos}


def _revisar_origen(factura: dict, bloqueos: list[str], avisos: list[str]) -> None:
    """Que el archivo sea una factura real, validada y entera (anexo técnico 1.9, `docs/DIAN_FACTURA_XML.md`)."""
    validacion = factura["validacion"]
    if validacion["validada"] is False:
        bloqueos.append(f"La DIAN no validó esta factura ({validacion['mensaje'] or validacion['codigo']}).")
    elif validacion["validada"] is None:
        avisos.append("El archivo no trae la validación de la DIAN. Confirma que la factura fue aceptada.")
    if factura.get("ambiente") and factura["ambiente"] != "1":
        bloqueos.append(
            "La factura se hizo en el ambiente de pruebas de la DIAN: no tiene validez legal. Carga la factura real."
        )
    cufe = factura["cufe"]
    otros = {c for c in factura.get("cufes_contenedor", []) if c and c != cufe}
    if otros:
        bloqueos.append(
            "El archivo está mezclado o alterado: la validación de la DIAN es de otra factura (el CUFE no coincide). "
            "Descarga de nuevo el archivo de la DIAN."
        )
    if cufe and not re.fullmatch(r"[0-9a-fA-F]{96}", cufe):
        avisos.append("El CUFE no tiene el formato de la DIAN (96 letras y números). Revisa el archivo.")
    if factura["moneda"] != "COP":
        bloqueos.append(f"La factura está en {factura['moneda']}: la plataforma solo registra facturas en pesos.")
    for quien, parte in (("de la empresa que factura", factura["emisor"]), ("del cliente", factura["cliente"])):
        if parte["nit"] and parte["dv"] and parte.get("tipo_documento", "") in ("", "31"):
            try:
                esperado = calcular_dv_nit(parte["nit"])
            except DocumentoInvalido:
                continue
            if parte["dv"] != esperado:
                avisos.append(
                    f"El dígito de verificación del NIT {quien} ({parte['nit']}-{parte['dv']}) no corresponde: "
                    f"debería ser {esperado}. Revisa la factura."
                )
    if factura.get("tipo_factura") and factura["tipo_factura"] != "01":
        avisos.append(
            f"Es una factura de tipo {factura['tipo_factura']} (no es una venta nacional normal, tipo 01). Revísala."
        )
    for campo, texto in (("descuentos", "descuentos"), ("cargos", "cargos"), ("anticipos", "anticipos")):
        if factura.get(campo):
            avisos.append(f"La factura tiene {texto} por {pesos(factura[campo])}.")


def _revisar_valores(empresa: Empresa, factura: dict, plataforma: dict, bloqueos: list[str], avisos: list[str]) -> None:
    """IVA y total contra el cálculo de la plataforma, con las tolerancias de la DIAN (P-83)."""
    subtotal = factura["subtotal"]
    for otro in factura.get("otros_impuestos", []):
        bloqueos.append(
            f"La factura cobra {otro['nombre']} ({pesos(otro['valor'])}). La plataforma solo registra facturas con "
            "IVA: revísala con quien lleva las cuentas."
        )
    tarifas = factura.get("tarifas_iva", [])
    if len(tarifas) > 1:
        bloqueos.append(
            "La factura tiene varias tarifas de IVA ("
            + ", ".join(f"{t.normalize():f} %" for t in tarifas)
            + "). La plataforma calcula el IVA con una sola tarifa y no puede registrarla así."
        )
        return
    try:
        calculado = calcular_iva(empresa, subtotal, factura["fecha_emision"])
    except ParametroNoEncontrado as error:
        bloqueos.append(str(error))
        return
    plataforma["iva_calculado"] = calculado
    try:
        iva = valores_dian(empresa, subtotal, factura["fecha_emision"], factura["iva"], factura["total"])
    except ErrorFacturacion as error:
        bloqueos.append(f"{error} (La factura de la DIAN manda, D-38.)")
        return
    plataforma["iva_a_registrar"] = iva
    plataforma["total_calculado"] = subtotal + iva
    if iva != calculado:
        avisos.append(
            f"La DIAN redondeó el IVA: la plataforma calcula {pesos(calculado)} y la factura dice {pesos(iva)}. "
            "Se registra el de la factura (la DIAN lo permite)."
        )
    total = factura["total"]
    if total is not None and redondear(total) != subtotal + iva:
        avisos.append(
            f"El total de la factura ({pesos(total)}) difiere por redondeo del valor antes de IVA más el IVA "
            f"({pesos(subtotal + iva)}). Se registra {pesos(subtotal + iva)}."
        )


def avisos_resolucion(factura: dict, hoy: datetime.date) -> list[str]:
    """Avisos sobre la resolución de numeración que trae la factura: fuera de rango o de vigencia, o a punto de
    agotarse (quedan pocos números o pocos días). Sirven para pedir a tiempo una resolución nueva a la DIAN."""
    resolucion = factura.get("resolucion")
    if not resolucion:
        return []
    avisos = []
    digitos = re.search(r"(\d+)$", factura["numero"] or "")
    numero = int(digitos.group(1)) if digitos else None
    desde, hasta = resolucion.get("desde"), resolucion.get("hasta")
    vence = resolucion.get("vigente_hasta")
    emision = factura["fecha_emision"]
    if numero is not None and desde is not None and hasta is not None:
        if not desde <= numero <= hasta:
            avisos.append(
                f"El número {factura['numero']} está fuera del rango autorizado por la DIAN ({desde} a {hasta})."
            )
        elif hasta - numero < AVISO_NUMEROS_RESTANTES:
            avisos.append(
                f"Quedan {hasta - numero} números de la resolución de facturación (hasta el {hasta}). Pide a tiempo "
                "una resolución nueva a la DIAN."
            )
    if vence is not None:
        if emision > vence:
            avisos.append(
                f"La factura se emitió después de que venció la resolución de facturación ({vence:%d/%m/%Y})."
            )
        elif (vence - hoy).days < AVISO_DIAS_RESOLUCION:
            avisos.append(f"La resolución de facturación vence el {vence:%d/%m/%Y}. Pide a tiempo una nueva a la DIAN.")
    return avisos


# Avisos de la resolución de numeración: cuántos números o días antes avisar (no son reglas de dinero).
AVISO_NUMEROS_RESTANTES = 50
AVISO_DIAS_RESOLUCION = 60


def proyectos_para_factura(
    empresa: Empresa, cliente, subtotal: Decimal, limite: int = 30, asignado: dict[int, Decimal] | None = None
) -> list[dict]:
    """Trabajos del cliente que la factura puede cubrir, con lo que les falta por facturar. Primero los que les falta
    justo el valor de la factura (`coincide`), luego los que tienen saldo, de los más recientes a los más antiguos.

    `asignado` (carga masiva): lo que otras facturas del mismo lote ya le asignaron a cada trabajo.
    """
    asignado = asignado or {}
    proyectos = (
        Proyecto.objects.filter(empresa=empresa, cliente=cliente)
        .exclude(estado=Proyecto.Estado.CANCELADO)
        .annotate(
            facturado=Sum(
                "documentos_cubiertos__valor",
                filter=Q(documentos_cubiertos__documento__estado=DocumentoCobro.Estado.EMITIDO),
                default=CERO,
            )
        )
        .order_by("-fecha_inicio", "-id")[:200]
    )
    filas = []
    for p in proyectos:
        facturado = p.facturado + asignado.get(p.pk, CERO)
        pendiente = p.valor_neto - facturado
        filas.append(
            {
                "id": p.pk,
                "nombre": " · ".join(x for x in (cliente.nombre, p.referencia or p.descripcion) if x),
                "referencia": p.referencia,
                "fecha_inicio": p.fecha_inicio,
                "valor_neto": p.valor_neto,
                "facturado": facturado,
                "por_facturar": pendiente,
                "coincide": pendiente == subtotal,
            }
        )
    filas.sort(key=lambda f: (not f["coincide"], f["por_facturar"] <= 0))
    return filas[:limite]


# --- Cliente y trabajo desde la factura (D-41) ---------------------------------------------------------------------

# Tipo de documento de la DIAN (tabla 13.2.1) → el de la plataforma.
TIPOS_DOCUMENTO_DIAN = {
    "31": TipoDocumento.NIT,
    "13": TipoDocumento.CC,
    "22": TipoDocumento.CE,
    "41": TipoDocumento.PASAPORTE,
}
# En `elecciones`: crear un trabajo nuevo para la factura en vez de usar uno existente.
TRABAJO_NUEVO = "nuevo"


def datos_cliente_nuevo(factura: dict) -> dict:
    """Datos con los que se crearía el cliente de la factura (o `error` si no se puede crear solo)."""
    parte = factura["cliente"]
    tipo = TIPOS_DOCUMENTO_DIAN.get(parte["tipo_documento"], TipoDocumento.NIT if parte["dv"] else TipoDocumento.CC)
    nombre = normalizar_nombre(parte["nombre"])[:150]
    try:
        numero, dv = validar_documento(tipo, parte["nit"], "")
    except DocumentoInvalido as error:
        return {"error": f"No se puede crear el cliente de la factura: {error.mensaje}"}
    if not nombre:
        return {"error": "La factura no trae el nombre del cliente: créalo primero en Clientes."}
    mismo_nombre = Cliente.objects.filter(nombre__iexact=nombre).first()
    if mismo_nombre is not None:
        return {
            "error": f"Ya hay un cliente llamado «{mismo_nombre.nombre}» sin el NIT {numero}. Agrégale ese NIT en "
            "Clientes y vuelve a cargar la factura."
        }
    correo = next((c for c in re.split(r"[;,\s]+", parte.get("correo", "")) if _correo_valido(c)), "")
    return {
        "nombre": nombre,
        "razon_social": normalizar_nombre(parte["nombre"])[:200],
        "tipo_documento": tipo,
        "numero_documento": numero,
        "digito_verificacion": dv,
        "email": correo,
        "telefono": (parte.get("telefono") or "")[:30],
    }


def _correo_valido(correo: str) -> bool:
    try:
        validate_email(correo)
    except ValidationError:
        return False
    return True


def _crear_cliente(datos: dict, usuario) -> Cliente:
    return Cliente.objects.create(**datos, creado_por=usuario, actualizado_por=usuario)


def _crear_trabajo(empresa: Empresa, cliente: Cliente, factura: dict, numero: str, usuario) -> Proyecto:
    """Un trabajo con la fecha y el valor antes de IVA de la factura; la descripción sale de su primera línea."""
    linea = next((ln["descripcion"] for ln in factura["lineas"] if ln["descripcion"]), "")
    return guardar_proyecto(
        datos={
            "cliente": cliente,
            "descripcion": (linea or f"Trabajo de la factura {numero}")[:250],
            "fecha_inicio": factura["fecha_emision"],
            "valor_neto": factura["subtotal"],
            "notas": f"Creado al registrar la factura {numero} de la DIAN.",
        },
        desglose=None,
        usuario=usuario,
        empresa=empresa,
    )


# --- Carga masiva (T-55) -------------------------------------------------------------------------------------------


class EstadoLote:
    """Cómo queda cada factura de un lote."""

    LISTA = "LISTA"  # sin bloqueos y con un solo trabajo que coincide: se registra con un clic
    ELEGIR = "ELEGIR"  # sin bloqueos, pero la persona debe elegir el trabajo
    YA_REGISTRADA = "YA_REGISTRADA"
    BLOQUEADA = "BLOQUEADA"
    ERROR = "ERROR"  # el archivo no se pudo leer


def _clave_factura(factura: dict, archivo: str) -> str:
    """Identifica una factura dentro del lote (para que la persona elija el trabajo y se registre la misma)."""
    return factura["cufe"] or f"{archivo}#{factura['numero']}"


def revisar_lote_dian(archivos: list[tuple[str, bytes]], hoy: datetime.date | None = None) -> dict:
    """Lee una o varias facturas (T-55): `archivos` = [(nombre, contenido)], cada uno un .xml, el .zip de la DIAN o
    un .zip con muchas. Revisa cada factura contra la plataforma. No guarda nada.

    Cada fila trae su estado (`EstadoLote`), lo leído y revisado (`revisar_lectura`) y, si hay un solo trabajo al que
    le falta justo el valor de la factura, ese trabajo como `proyecto_sugerido`. El saldo que una factura toma de un
    trabajo ya no se le sugiere a la siguiente. Una factura repetida dentro del .zip se bloquea.
    """
    lote = dian.leer_varios(archivos)
    asignado: dict[int, Decimal] = {}
    vistos: dict[str, str] = {}
    filas = []
    for entrada in lote["facturas"]:
        archivo = entrada["archivo"]
        if entrada["error"]:
            filas.append(
                {"clave": f"{archivo}#error", "archivo": archivo, "estado": EstadoLote.ERROR, "error": entrada["error"]}
            )
            continue
        factura = entrada["factura"]
        revision = revisar_lectura(factura, asignado=asignado, hoy=hoy, crear_faltantes=True)
        clave = _clave_factura(factura, archivo)
        repetida_en = vistos.get(factura["cufe"] or factura["numero"])
        if repetida_en:
            revision["bloqueos"].insert(0, f"Esta factura está repetida en lo que cargaste (también en {repetida_en}).")
        else:
            vistos[factura["cufe"] or factura["numero"]] = archivo
        sugerido: int | str | None = None
        if not revision["bloqueos"] and revision["plataforma"]["crear"]:
            sugerido = TRABAJO_NUEVO
        elif not revision["bloqueos"]:
            coinciden = [p for p in revision["plataforma"]["proyectos"] if p["coincide"]]
            if len(coinciden) == 1:
                sugerido = coinciden[0]["id"]
                asignado[sugerido] = asignado.get(sugerido, CERO) + factura["subtotal"]
        if revision["plataforma"]["ya_registrada"] and not repetida_en:
            estado = EstadoLote.YA_REGISTRADA
        elif revision["bloqueos"]:
            estado = EstadoLote.BLOQUEADA
        else:
            estado = EstadoLote.LISTA if sugerido else EstadoLote.ELEGIR
        filas.append(
            {"clave": clave, "archivo": archivo, "estado": estado, "error": None, "proyecto_sugerido": sugerido}
            | revision
        )
    resumen = {e: sum(1 for f in filas if f["estado"] == e) for e in vars(EstadoLote) if not e.startswith("_")}
    return {"filas": filas, "ignorados": lote["ignorados"], "resumen": resumen}


def registrar_lote_dian(archivos: list[tuple[str, bytes]], elecciones: dict[str, int | str], usuario) -> list[dict]:
    """Registra las facturas elegidas de un lote (T-55). `elecciones`: clave de la factura → id del trabajo o
    `TRABAJO_NUEVO`. Si el cliente no está, se crea con los datos de la factura; con `TRABAJO_NUEVO` (o si el cliente
    no tiene trabajos) se crea el trabajo (D-41). Todo lo de una factura se guarda junto o nada.

    Los archivos se vuelven a leer y a revisar aquí (no se confía en lo que mande la pantalla salvo la elección del
    trabajo). Cada factura se registra por separado: si una falla, las demás siguen. Devuelve una fila por factura
    elegida con `estado` REGISTRADA o ERROR.
    """
    lote = dian.leer_varios(archivos)
    resultados = []
    pendientes = dict(elecciones)
    for entrada in lote["facturas"]:
        factura = entrada["factura"]
        if factura is None:
            continue
        clave = _clave_factura(factura, entrada["archivo"])
        if clave not in pendientes:
            continue
        eleccion = pendientes.pop(clave)
        resultados.append(_registrar_de_lote(factura, entrada["archivo"], clave, eleccion, usuario))
    for clave in pendientes:
        resultados.append(
            {"clave": clave, "archivo": "", "numero": "", "estado": "ERROR", "mensaje": "No está en el archivo."}
        )
    return resultados


class _NoSeRegistra(Exception):
    """Algo de una factura del lote no se puede hacer: se deshace lo que se había creado para ella."""


def _registrar_de_lote(factura: dict, archivo: str, clave: str, eleccion: int | str, usuario) -> dict:
    fila = {"clave": clave, "archivo": archivo, "numero": factura["numero"], "documento": None}
    creados: list[str] = []
    try:
        with transaction.atomic():
            proyecto = _trabajo_para_registrar(factura, eleccion, usuario, creados)
            documento = registrar_documento(
                proyecto=proyecto,
                numero=normalizar_numero(factura["numero"], tipo_de_documento(proyecto.empresa)),
                fecha_emision=factura["fecha_emision"],
                subtotal=factura["subtotal"],
                dias_pago=factura["dias_pago"],
                notas=" · ".join(factura["notas"])[:500],
                cufe=factura["cufe"],
                iva_dian=factura["iva"],
                total_dian=factura["total"],
                usuario=usuario,
            )
    except (_NoSeRegistra, ErrorFacturacion, ErrorProyecto, ParametroNoEncontrado) as error:
        return fila | {"estado": "ERROR", "mensaje": str(error)}
    except IntegrityError:
        return fila | {"estado": "ERROR", "mensaje": "Esa factura ya está registrada (número o CUFE repetido)."}
    hecho = f"{documento.numero} por {pesos(documento.total)} · {proyecto}"
    if creados:
        hecho += f" (se creó {' y '.join(creados)})"
    return fila | {"estado": "REGISTRADA", "numero": documento.numero, "documento": documento.pk, "mensaje": hecho}


def _trabajo_para_registrar(factura: dict, eleccion: int | str, usuario, creados: list[str]) -> Proyecto:
    """El trabajo de la factura: el elegido o uno nuevo (y el cliente, si no estaba). Se revisa de nuevo aquí."""
    revision = revisar_lectura(factura, crear_faltantes=True)
    if revision["bloqueos"]:
        raise _NoSeRegistra(revision["bloqueos"][0])
    plataforma = revision["plataforma"]
    empresa = Empresa.objects.get(codigo=plataforma["empresa"])
    crear = plataforma["crear"] or {}
    if crear.get("cliente"):
        if not usuario.has_perm("terceros.add_cliente"):
            raise _NoSeRegistra("No tienes permiso para crear clientes: pide que creen el cliente de esta factura.")
        cliente = _crear_cliente(crear["cliente"], usuario)
        creados.append(f"el cliente {cliente.nombre}")
    else:
        cliente = Cliente.objects.get(pk=plataforma["cliente"]["id"])
    if eleccion == TRABAJO_NUEVO or crear.get("trabajo"):
        if not usuario.has_perm("proyectos.add_proyecto"):
            raise _NoSeRegistra("No tienes permiso para crear trabajos: pide que creen el trabajo de esta factura.")
        creados.append("el trabajo")
        return _crear_trabajo(empresa, cliente, factura, plataforma["numero"], usuario)
    proyecto = (
        Proyecto.objects.select_related("empresa", "cliente")
        .filter(pk=eleccion, empresa=empresa, cliente=cliente)
        .first()
    )
    if proyecto is None:
        raise _NoSeRegistra("El trabajo elegido no es de este cliente ni de esta empresa.")
    return proyecto


@transaction.atomic
def anular_documento(
    documento: DocumentoCobro, usuario, tiene_pagos: bool, reemplazado_por: DocumentoCobro | None = None
) -> DocumentoCobro:
    """Anula un documento sin pagos (`tiene_pagos` lo dice quien conoce los recaudos: no se importa ese módulo).

    `reemplazado_por` (B-7): el documento vigente que lo reemplaza, de la misma empresa y el mismo cliente.
    """
    documento = DocumentoCobro.objects.select_for_update().select_related("proyecto").get(pk=documento.pk)
    if documento.estado == DocumentoCobro.Estado.ANULADO:
        raise ErrorFacturacion("Este documento ya estaba anulado.")
    if tiene_pagos:
        raise ErrorFacturacion("Este documento ya tiene pagos del cliente. Anula primero el pago.")
    if reemplazado_por is not None:
        nuevo = DocumentoCobro.objects.select_related("proyecto").get(pk=reemplazado_por.pk)
        if nuevo.pk == documento.pk:
            raise ErrorFacturacion("Un documento no se reemplaza a sí mismo.")
        if nuevo.estado != DocumentoCobro.Estado.EMITIDO:
            raise ErrorFacturacion(f"{nuevo.numero} está anulado: elige el documento vigente que lo reemplaza.")
        if nuevo.empresa_id != documento.empresa_id or nuevo.proyecto.cliente_id != documento.proyecto.cliente_id:
            raise ErrorFacturacion(f"{nuevo.numero} es de otro cliente o de otra empresa.")
    documento.estado = DocumentoCobro.Estado.ANULADO
    documento.reemplazado_por = reemplazado_por
    documento.actualizado_por = usuario
    documento.save(update_fields=["estado", "reemplazado_por", "actualizado_por", "actualizado_en"])
    return documento
