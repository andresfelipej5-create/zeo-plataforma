"""Cargar facturas de compra de la DIAN (T-56): el XML que un proveedor le envía a ZËO o a JB.

La factura es la misma de la DIAN con los papeles al revés: el proveedor es el emisor y la empresa es el adquiriente.
Cada factura va a uno de dos lugares:
  - EGRESO: gasto de la empresa (arriendo, software, servicios…) → `FacturaEgreso` por pagar; se paga con egresos.
  - COSTO: gasto de un trabajo → `CostoProyecto` del trabajo, por pagar en Cartera (como siempre).
Lo que falta se crea solo al registrar (D-41): el proveedor, con los datos del XML. La categoría se propone con la que
se usó la última vez con ese proveedor. Leer no guarda nada; registrar vuelve a leer y revisar en el servidor, y cada
factura se guarda junta o nada.
"""

import datetime
import re
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction

from apps.catalogos.models import CategoriaConcepto
from apps.core import dian
from apps.core.formato import pesos
from apps.core.models import Empresa
from apps.costos.models import CostoProyecto
from apps.costos.services import ErrorCosto, guardar_costo
from apps.proyectos.models import Proyecto
from apps.terceros.models import Proveedor, TipoDocumento
from apps.terceros.services import DocumentoInvalido, normalizar_nombre, validar_documento

from . import selectors
from .models import CategoriaEgreso, FacturaEgreso

CERO = Decimal("0.00")
EGRESO, COSTO = "EGRESO", "COSTO"
DIAS_PAGO_SIN_FECHA = 30  # si la factura no trae vencimiento ni el proveedor días de crédito (como D-18)


class Estado:
    LISTA = "LISTA"  # sin bloqueos y con categoría propuesta: se registra con un clic
    ELEGIR = "ELEGIR"  # falta elegir la categoría
    YA_REGISTRADA = "YA_REGISTRADA"
    BLOQUEADA = "BLOQUEADA"
    ERROR = "ERROR"  # el archivo no se pudo leer


class _NoSeRegistra(Exception):
    """Algo de una factura no se puede hacer: se deshace lo que se había creado para ella."""


def _digitos(texto: str) -> str:
    return re.sub(r"\D", "", texto or "")


def _correo(texto: str) -> str:
    for candidato in re.split(r"[;,\s]+", texto or ""):
        try:
            validate_email(candidato)
        except ValidationError:
            continue
        return candidato
    return ""


def datos_proveedor_nuevo(factura: dict) -> dict:
    """Datos con los que se crearía el proveedor (o `error` si no se puede crear solo)."""
    parte = factura["emisor"]
    tipo = dian.TIPOS_DOCUMENTO.get(parte["tipo_documento"], TipoDocumento.NIT if parte["dv"] else TipoDocumento.CC)
    nombre = normalizar_nombre(parte["nombre"])[:150]
    try:
        numero, dv = validar_documento(tipo, parte["nit"], "")
    except DocumentoInvalido as error:
        return {"error": f"No se puede crear el proveedor de la factura: {error.mensaje}"}
    if not nombre:
        return {"error": "La factura no trae el nombre del proveedor: créalo primero en Proveedores."}
    mismo = Proveedor.objects.filter(nombre__iexact=nombre).first()
    if mismo is not None:
        return {
            "error": f"Ya hay un proveedor llamado «{mismo.nombre}» sin el NIT {numero}. Agrégale ese NIT en "
            "Proveedores y vuelve a cargar la factura."
        }
    correo, telefono = _correo(parte.get("correo", "")), (parte.get("telefono") or "")[:30]
    contacto = " · ".join(x for x in (correo, telefono) if x)
    return {
        "nombre": nombre,
        "tipo_documento": tipo,
        "numero_documento": numero,
        "digito_verificacion": dv,
        # Correo y teléfono son datos sensibles del proveedor (tabla aparte): aquí solo quedan en las notas.
        "notas": f"Creado desde una factura de la DIAN. Contacto de facturación: {contacto}" if contacto else "",
    }


def _vencimiento(factura: dict, proveedor: Proveedor | None) -> datetime.date:
    if factura["fecha_vencimiento"]:
        return factura["fecha_vencimiento"]
    dias = proveedor.dias_credito if proveedor and proveedor.dias_credito is not None else DIAS_PAGO_SIN_FECHA
    return factura["fecha_emision"] + datetime.timedelta(days=dias)


def _concepto(factura: dict) -> str:
    linea = next((ln["descripcion"] for ln in factura["lineas"] if ln["descripcion"]), "")
    return (linea or (factura["notas"][0] if factura["notas"] else "") or f"Factura {factura['numero']}")[:200]


def revisar_compra(factura: dict) -> dict:
    """Compara una factura de compra ya leída con la plataforma. No guarda nada."""
    bloqueos: list[str] = []
    avisos: list[str] = []
    validada = factura["validacion"]["validada"]
    if validada is False:
        bloqueos.append(f"La DIAN no validó esta factura ({factura['validacion']['mensaje'] or 'rechazada'}).")
    elif validada is None:
        avisos.append("El archivo no trae la respuesta de la DIAN: no se puede confirmar que esté validada.")
    if factura["ambiente"] and factura["ambiente"] != "1":
        bloqueos.append("Es una factura del ambiente de pruebas de la DIAN, no una factura real.")
    if factura["moneda"] and factura["moneda"] != "COP":
        bloqueos.append(f"La factura está en {factura['moneda']}; la plataforma solo maneja pesos (COP).")

    empresas = list(Empresa.objects.filter(activo=True))
    nit_emisor, nit_adquiriente = _digitos(factura["emisor"]["nit"]), _digitos(factura["cliente"]["nit"])
    if any(_digitos(e.numero_documento) == nit_emisor for e in empresas if e.numero_documento):
        bloqueos.append("Esta factura la emitió una empresa de la plataforma: es una venta. Cárgala en Facturación.")
    empresa = next(
        (e for e in empresas if e.numero_documento and _digitos(e.numero_documento) == nit_adquiriente), None
    )
    if empresa is None:
        bloqueos.append(
            f"La factura es para {factura['cliente']['nombre'] or 'otra empresa'} "
            f"(NIT {nit_adquiriente or 'sin NIT'}), no para una empresa de la plataforma."
        )

    proveedor = Proveedor.objects.filter(numero_documento=nit_emisor).first() if nit_emisor else None
    crear_proveedor = None
    if proveedor is None and not bloqueos:
        nuevo = datos_proveedor_nuevo(factura)
        if nuevo.get("error"):
            bloqueos.append(nuevo["error"])
        else:
            crear_proveedor = nuevo
    elif proveedor is not None and not proveedor.activo:
        bloqueos.append(f"El proveedor {proveedor.nombre} está desactivado.")

    total = factura["a_pagar"] or factura["total"] or CERO
    ya = _ya_registrada(factura, proveedor)
    if ya:
        bloqueos.insert(0, f"La factura {factura['numero']} de este proveedor ya está registrada ({ya['donde']}).")
    if total <= 0:
        bloqueos.append("La factura no trae un valor a pagar.")
    if factura["otros_impuestos"]:
        nombres = ", ".join(o["nombre"] for o in factura["otros_impuestos"])
        avisos.append(f"La factura trae otros impuestos ({nombres}): quedan incluidos en el total.")
    if factura["anticipos"] and factura["anticipos"] > 0:
        avisos.append(
            f"La factura descuenta anticipos por {pesos(factura['anticipos'])}: se registra lo que falta pagar."
        )

    return {
        "factura": factura,
        "plataforma": {
            "empresa": empresa.codigo if empresa else None,
            "proveedor": {"id": proveedor.pk, "nombre": proveedor.nombre} if proveedor else None,
            "crear_proveedor": (
                {"nombre": crear_proveedor["nombre"], "numero_documento": crear_proveedor["numero_documento"]}
                if crear_proveedor
                else None
            ),
            "numero": factura["numero"],
            "concepto": _concepto(factura),
            "total": total,
            "vencimiento": _vencimiento(factura, proveedor),
            "categoria_sugerida": selectors.categoria_sugerida(proveedor.pk) if proveedor else None,
            "categoria_costo_sugerida": _categoria_costo_sugerida(proveedor),
            "ya_registrada": ya,
        },
        "bloqueos": bloqueos,
        "avisos": avisos,
    }


def _ya_registrada(factura: dict, proveedor: Proveedor | None) -> dict | None:
    if factura["cufe"]:
        f = FacturaEgreso.objects.filter(cufe=factura["cufe"]).first()
        if f:
            return {"tipo": EGRESO, "id": f.pk, "donde": "en Egresos"}
    if proveedor is None:
        return None
    f = FacturaEgreso.objects.filter(proveedor=proveedor, numero__iexact=factura["numero"]).first()
    if f:
        return {"tipo": EGRESO, "id": f.pk, "donde": "en Egresos"}
    c = CostoProyecto.objects.filter(
        proveedor=proveedor, numero_documento__iexact=factura["numero"], activo=True
    ).first()
    if c:
        return {"tipo": COSTO, "id": c.pk, "donde": "como costo de un trabajo"}
    return None


def _categoria_costo_sugerida(proveedor: Proveedor | None) -> int | None:
    if proveedor is None:
        return None
    ultimo = CostoProyecto.objects.filter(proveedor=proveedor, activo=True).order_by("-fecha", "-id").first()
    if ultimo:
        return ultimo.categoria_id
    primera = proveedor.categorias.order_by("pk").first()
    return primera.pk if primera else None


def _clave(factura: dict, archivo: str) -> str:
    return factura["cufe"] or f"{archivo}#{factura['numero']}"


def revisar_compras(archivos: list[tuple[str, bytes]]) -> dict:
    """Lee una o varias facturas de compra y revisa cada una (estado, destino propuesto). No guarda nada."""
    lote = dian.leer_varios(archivos)
    vistos: dict[str, str] = {}
    filas = []
    for entrada in lote["facturas"]:
        archivo = entrada["archivo"]
        if entrada["error"]:
            filas.append(
                {"clave": f"{archivo}#error", "archivo": archivo, "estado": Estado.ERROR, "error": entrada["error"]}
            )
            continue
        factura = entrada["factura"]
        revision = revisar_compra(factura)
        llave = factura["cufe"] or f"{factura['emisor']['nit']}#{factura['numero']}"
        repetida_en = vistos.get(llave)
        if repetida_en:
            revision["bloqueos"].insert(0, f"Esta factura está repetida en lo que cargaste (también en {repetida_en}).")
        else:
            vistos[llave] = archivo
        sugerida = revision["plataforma"]["categoria_sugerida"]
        if revision["plataforma"]["ya_registrada"] and not repetida_en:
            estado = Estado.YA_REGISTRADA
        elif revision["bloqueos"]:
            estado = Estado.BLOQUEADA
        else:
            estado = Estado.LISTA if sugerida else Estado.ELEGIR
        filas.append(
            {
                "clave": _clave(factura, archivo),
                "archivo": archivo,
                "estado": estado,
                "error": None,
                "destino_sugerido": {"tipo": EGRESO, "categoria": sugerida},
            }
            | revision
        )
    resumen = {e: sum(1 for f in filas if f["estado"] == e) for e in vars(Estado) if not e.startswith("_")}
    return {"filas": filas, "ignorados": lote["ignorados"], "resumen": resumen}


def registrar_compras(archivos: list[tuple[str, bytes]], elecciones: dict[str, dict], usuario) -> list[dict]:
    """Registra las facturas elegidas. `elecciones`: clave → `{"tipo": "EGRESO", "categoria": id}` o
    `{"tipo": "COSTO", "proyecto": id, "categoria": id}`. Cada factura por separado: si una falla, las demás siguen."""
    lote = dian.leer_varios(archivos)
    pendientes = dict(elecciones)
    resultados = []
    for entrada in lote["facturas"]:
        factura = entrada["factura"]
        if factura is None:
            continue
        clave = _clave(factura, entrada["archivo"])
        if clave not in pendientes:
            continue
        resultados.append(_registrar_una(factura, entrada["archivo"], clave, pendientes.pop(clave), usuario))
    for clave in pendientes:
        resultados.append(
            {"clave": clave, "archivo": "", "numero": "", "estado": "ERROR", "mensaje": "No está en el archivo."}
        )
    return resultados


def _registrar_una(factura: dict, archivo: str, clave: str, destino: dict, usuario) -> dict:
    fila = {"clave": clave, "archivo": archivo, "numero": factura["numero"], "tipo": destino.get("tipo"), "id": None}
    creados: list[str] = []
    try:
        with transaction.atomic():
            revision = revisar_compra(factura)
            if revision["bloqueos"]:
                raise _NoSeRegistra(revision["bloqueos"][0])
            plataforma = revision["plataforma"]
            empresa = Empresa.objects.get(codigo=plataforma["empresa"])
            proveedor = _proveedor(factura, plataforma, usuario, creados)
            if destino.get("tipo") == COSTO:
                registro = _como_costo(factura, plataforma, empresa, proveedor, destino, usuario)
                texto = f"costo de {registro.proyecto}"
            else:
                registro = _como_factura_egreso(factura, plataforma, empresa, proveedor, destino, usuario)
                vence = f"{registro.fecha_vencimiento:%d/%m/%Y}"
                texto = f"por pagar en Egresos ({registro.categoria.nombre}), vence el {vence}"
    except (_NoSeRegistra, ErrorCosto) as error:
        return fila | {"estado": "ERROR", "mensaje": str(error)}
    except IntegrityError:
        return fila | {"estado": "ERROR", "mensaje": "Esa factura ya está registrada (número o CUFE repetido)."}
    mensaje = f"{factura['numero']} de {proveedor.nombre} por {pesos(plataforma['total'])} · {texto}"
    if creados:
        mensaje += f" (se creó {' y '.join(creados)})"
    return fila | {"estado": "REGISTRADA", "id": registro.pk, "mensaje": mensaje}


def _proveedor(factura: dict, plataforma: dict, usuario, creados: list[str]) -> Proveedor:
    if plataforma["proveedor"]:
        return Proveedor.objects.get(pk=plataforma["proveedor"]["id"])
    if not usuario.has_perm("terceros.add_proveedor"):
        raise _NoSeRegistra("No tienes permiso para crear proveedores: pide que creen el proveedor de esta factura.")
    datos = datos_proveedor_nuevo(factura)
    proveedor = Proveedor.objects.create(**datos, creado_por=usuario, actualizado_por=usuario)
    creados.append(f"el proveedor {proveedor.nombre}")
    return proveedor


def _notas(factura: dict) -> str:
    partes = [f"Antes de IVA {pesos(factura['subtotal'])} · IVA {pesos(factura['iva'])}"]
    partes += factura["notas"]
    if factura["cufe"]:
        partes.append(f"CUFE {factura['cufe']}")
    return " · ".join(partes)[:2000]


def _como_factura_egreso(factura, plataforma, empresa, proveedor, destino, usuario) -> FacturaEgreso:
    if not usuario.has_perm("egresos.add_facturaegreso"):
        raise _NoSeRegistra("No tienes permiso para registrar facturas de egreso.")
    categoria = CategoriaEgreso.objects.filter(pk=destino.get("categoria"), activo=True).first()
    if categoria is None:
        raise _NoSeRegistra("Elige la categoría del gasto.")
    return FacturaEgreso.objects.create(
        empresa=empresa,
        proveedor=proveedor,
        categoria=categoria,
        numero=factura["numero"][:40],
        cufe=factura["cufe"],
        fecha_emision=factura["fecha_emision"],
        fecha_vencimiento=_vencimiento(factura, proveedor),
        subtotal=factura["subtotal"],
        iva=factura["iva"],
        total=plataforma["total"],
        concepto=plataforma["concepto"],
        notas=" · ".join(factura["notas"])[:2000],
        creado_por=usuario,
        actualizado_por=usuario,
    )


def _como_costo(factura, plataforma, empresa, proveedor, destino, usuario) -> CostoProyecto:
    if not usuario.has_perm("costos.add_costoproyecto"):
        raise _NoSeRegistra("No tienes permiso para registrar costos de trabajos.")
    proyecto = Proyecto.objects.filter(pk=destino.get("proyecto")).first()
    if proyecto is None:
        raise _NoSeRegistra("Elige el trabajo del costo.")
    if proyecto.estado == Proyecto.Estado.CANCELADO:
        raise _NoSeRegistra(f"El trabajo {proyecto} está cancelado.")
    categoria = CategoriaConcepto.objects.filter(pk=destino.get("categoria")).first()
    if categoria is None:
        raise _NoSeRegistra("Elige el concepto del costo (asistencia, equipo, transporte…).")
    return guardar_costo(
        datos={
            "proyecto": proyecto,
            "proveedor": proveedor,
            "categoria": categoria,
            "descripcion": plataforma["concepto"],
            "valor": plataforma["total"],
            "fecha": factura["fecha_emision"],
            "numero_documento": factura["numero"][:40],
            "notas": _notas(factura),
            # La que paga (B-5): la empresa a la que va la factura.
            "empresa": empresa,
        },
        usuario=usuario,
    )
