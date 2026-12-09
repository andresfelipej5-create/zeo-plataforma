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

from django.db import transaction
from django.db.models import Q, Sum

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import ParametroNoEncontrado, parametro_vigente
from apps.core.formato import pesos
from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.proyectos.services import ErrorProyecto, registrar_al_cambiar_valor, registrar_al_cancelar
from apps.terceros.models import Cliente

from . import dian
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
        raise ErrorFacturacion("Escriba el número del documento.")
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
            raise ErrorFacturacion(f"El trabajo «{otro}» está dos veces. Déjelo una sola vez.")
        vistos.add(otro.pk)
        if otro.empresa_id != proyecto.empresa_id or otro.cliente_id != proyecto.cliente_id:
            raise ErrorFacturacion(
                f"El trabajo «{otro}» es de otro cliente o de otra empresa. Un documento solo puede cubrir trabajos "
                "del mismo cliente y la misma empresa."
            )
        if otro.estado == Proyecto.Estado.CANCELADO:
            raise ErrorFacturacion(f"El trabajo «{otro}» está cancelado: no se le registran facturas.")
        if valor is None or valor <= 0:
            raise ErrorFacturacion(f"Escriba cuánto del documento corresponde a «{otro}» (mayor que cero).")
    if proyecto.pk not in vistos:
        raise ErrorFacturacion("El reparto debe incluir el trabajo principal del documento.")
    return sorted(reparto, key=lambda par: par[0].pk != proyecto.pk)


def revisar_numero(empresa: Empresa, tipo: str, numero: str, fecha_emision: datetime.date, confirmado: bool) -> None:
    """Un número de factura no se repite nunca (la DIAN lo garantiza). Una cuenta de cobro del histórico puede
    repetirlo (CC001, CC002… con clientes distintos, B-2) si la persona lo confirma; desde el corte, no (D-37)."""
    if not DocumentoCobro.objects.filter(empresa=empresa, tipo=tipo, numero=numero).exists():
        return
    if tipo == DocumentoCobro.Tipo.FACTURA:
        raise ErrorFacturacion(f"Ya hay una factura {numero} registrada. Revise el número.")
    if FECHA_CORTE_NUMERACION is not None and fecha_emision >= FECHA_CORTE_NUMERACION:
        raise ErrorFacturacion(
            f"Ya hay una cuenta de cobro {numero}. Desde el {FECHA_CORTE_NUMERACION:%d/%m/%Y} cada cuenta de cobro "
            "lleva un número nuevo: use el siguiente."
        )
    if not confirmado:
        raise NumeroRepetido(
            f"Ya hay una cuenta de cobro {numero} registrada. Si de verdad es otra con el mismo número, confirme "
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
    Si viene de la factura electrónica (E5-3): el CUFE no se repite y `iva_dian`/`total_dian` deben coincidir con el
    cálculo (`revisar_valores_dian`).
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
    revisar_valores_dian(empresa, subtotal, fecha_emision, iva_dian, total_dian)
    plazo = dias_pago if dias_pago is not None else plazo_de_pago(proyecto.cliente)
    iva = calcular_iva(empresa, subtotal, fecha_emision)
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


def revisar_valores_dian(empresa: Empresa, subtotal: Decimal, fecha: datetime.date, iva_dian, total_dian) -> None:
    """RN-06b (D-38): manda la factura de la DIAN. Si su IVA o su total no coinciden al centavo con lo que calcula la
    plataforma, no se registra (la plataforma no guarda un IVA distinto del que calcula: eso lo decide Andrés)."""
    iva = calcular_iva(empresa, subtotal, fecha)
    if iva_dian is not None and redondear(iva_dian) != iva:
        raise ErrorFacturacion(
            f"El IVA de la factura de la DIAN ({pesos(iva_dian)}) no coincide con el que calcula la plataforma "
            f"({pesos(iva)}). Revise la factura antes de registrarla."
        )
    if total_dian is not None and redondear(total_dian) != subtotal + iva:
        raise ErrorFacturacion(
            f"El total de la factura de la DIAN ({pesos(total_dian)}) no coincide con el que calcula la plataforma "
            f"({pesos(subtotal + iva)}). Revise la factura antes de registrarla."
        )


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
            f"{pesos(nuevo_valor)}. Anule o corrija primero la factura (nota crédito) o revise el valor."
        )


@registrar_al_cancelar
def no_cancelar_con_facturas(proyecto: Proyecto) -> None:
    """Un trabajo con facturas vigentes no se cancela: primero se anula la factura (o se hace la nota crédito)."""
    if facturado_del_proyecto(proyecto) > 0:
        raise ErrorProyecto(
            "Este trabajo tiene facturas vigentes. Anule primero la factura (o registre la nota crédito) y luego "
            "cancélelo."
        )


def _solo_digitos(texto: str) -> str:
    return re.sub(r"\D", "", texto or "")


def revisar_factura_dian(contenido: bytes) -> dict:
    """Lee el .zip de la factura electrónica (E5-3) y lo compara con la plataforma. No guarda nada.

    Devuelve lo leído (`factura`), lo que encontró en la plataforma (`plataforma`: empresa, cliente, trabajos
    sugeridos, cálculo de IVA y total) y por qué no se puede registrar todavía (`bloqueos`) o qué revisar (`avisos`).
    Lanza `dian.ErrorArchivoDian` si el archivo no se puede leer.
    """
    factura = dian.leer_zip(contenido)
    bloqueos: list[str] = []
    avisos: list[str] = []
    plataforma: dict = {
        "empresa": None,
        "cliente": None,
        "proyectos": [],
        "numero": "",
        "ya_registrada": None,
        "iva_calculado": None,
        "total_calculado": None,
    }

    validacion = factura["validacion"]
    if validacion["validada"] is False:
        bloqueos.append(f"La DIAN no validó esta factura ({validacion['mensaje'] or validacion['codigo']}).")
    elif validacion["validada"] is None:
        avisos.append("El archivo no trae la validación de la DIAN. Confirme que la factura fue aceptada.")
    if factura["moneda"] != "COP":
        bloqueos.append(f"La factura está en {factura['moneda']}: la plataforma solo registra facturas en pesos.")
    if factura["descuentos"]:
        avisos.append(f"La factura tiene descuentos por {pesos(factura['descuentos'])}.")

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
        try:
            iva = calcular_iva(empresa, factura["subtotal"], factura["fecha_emision"])
        except ParametroNoEncontrado as error:
            bloqueos.append(str(error))
        else:
            plataforma["iva_calculado"] = iva
            plataforma["total_calculado"] = factura["subtotal"] + iva
            total = factura["total"]
            if iva != factura["iva"] or (total is not None and total != factura["subtotal"] + iva):
                bloqueos.append(
                    f"El IVA de la factura ({pesos(factura['iva'])}) no coincide con el que calcula la plataforma "
                    f"({pesos(iva)}). No se registra hasta revisarla (la factura de la DIAN manda, D-38)."
                )

    nit_cliente = _solo_digitos(factura["cliente"]["nit"])
    cliente = Cliente.objects.filter(numero_documento=nit_cliente).first() if nit_cliente else None
    if cliente is None:
        bloqueos.append(
            f"El cliente {factura['cliente']['nombre']} (NIT {nit_cliente or 'sin NIT'}) no está en la plataforma. "
            "Créelo primero en Clientes con ese NIT."
        )
    else:
        plataforma["cliente"] = {"id": cliente.pk, "nombre": cliente.nombre}
        if empresa is not None:
            plataforma["proyectos"] = proyectos_para_factura(empresa, cliente, factura["subtotal"])
            if not plataforma["proyectos"]:
                bloqueos.append(f"{cliente.nombre} no tiene trabajos de {empresa.codigo} para facturar.")
    return {"factura": factura, "plataforma": plataforma, "bloqueos": bloqueos, "avisos": avisos}


def proyectos_para_factura(empresa: Empresa, cliente, subtotal: Decimal, limite: int = 30) -> list[dict]:
    """Trabajos del cliente que la factura puede cubrir, con lo que les falta por facturar. Primero los que les falta
    justo el valor de la factura (`coincide`), luego los que tienen saldo, de los más recientes a los más antiguos."""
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
        pendiente = p.valor_neto - p.facturado
        filas.append(
            {
                "id": p.pk,
                "nombre": " · ".join(x for x in (cliente.nombre, p.referencia or p.descripcion) if x),
                "referencia": p.referencia,
                "fecha_inicio": p.fecha_inicio,
                "valor_neto": p.valor_neto,
                "facturado": p.facturado,
                "por_facturar": pendiente,
                "coincide": pendiente == subtotal,
            }
        )
    filas.sort(key=lambda f: (not f["coincide"], f["por_facturar"] <= 0))
    return filas[:limite]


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
        raise ErrorFacturacion("Este documento ya tiene pagos del cliente. Anule primero el pago.")
    if reemplazado_por is not None:
        nuevo = DocumentoCobro.objects.select_related("proyecto").get(pk=reemplazado_por.pk)
        if nuevo.pk == documento.pk:
            raise ErrorFacturacion("Un documento no se reemplaza a sí mismo.")
        if nuevo.estado != DocumentoCobro.Estado.EMITIDO:
            raise ErrorFacturacion(f"{nuevo.numero} está anulado: elija el documento vigente que lo reemplaza.")
        if nuevo.empresa_id != documento.empresa_id or nuevo.proyecto.cliente_id != documento.proyecto.cliente_id:
            raise ErrorFacturacion(f"{nuevo.numero} es de otro cliente o de otra empresa.")
    documento.estado = DocumentoCobro.Estado.ANULADO
    documento.reemplazado_por = reemplazado_por
    documento.actualizado_por = usuario
    documento.save(update_fields=["estado", "reemplazado_por", "actualizado_por", "actualizado_en"])
    return documento
