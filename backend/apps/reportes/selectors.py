"""Cartera: centro de control de lo que le deben a la empresa y lo que la empresa debe (E6-5, T-40).

Solo lee. Las reglas de cada lado viven en su módulo y aquí se reúnen con un mismo formato ("obligación"):
  - Por cobrar: documentos de cobro emitidos; saldo = total − (dinero recibido + retenciones) → `recaudos.selectors`.
  - Por pagar: costos vigentes; saldo = valor − pagos vigentes; vencimiento = fecha + días de crédito → `costos`.
  - Vencimiento, umbral "vence pronto" (D-19) y rangos de mora: `apps/core/vencimientos.py`.

Conceptos que no se mezclan (RF-75): facturado (documentos emitidos), recaudado (dinero que entró), por cobrar
(saldo de documentos), costos causados (lo que se le debe a proveedores), pagado (dinero que salió) y por pagar.

Por pagar "por confirmar" (B-9): costos que el Excel da por pagados sin un egreso que lo pruebe. Se listan con
`por_confirmar=True`, pero no suman al saldo, a lo vencido, a las edades, al ranking ni a las alertas: van en su
propio total hasta que Johan los resuelva.
Recaudado (T-48): incluye los cobros sin documento en efectivo (B-3); los **canjes no** son dinero que entró.

Egresos (E10-4, T-58): «Por pagar» suma las facturas de proveedores que no son de un trabajo (`FacturaEgreso`,
`origen=EGRESO`; los costos llevan `origen=COSTO`) y el flujo mensual suma lo que salió por egresos (impuestos, nómina,
arriendo, pagos de esas facturas…). Los egresos no son de un trabajo ni de un cliente: con esos filtros no aparecen.
"""

import datetime
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth

from apps.core.filters import filtrar_por_empresa
from apps.core.vencimientos import (
    DIAS_POR_VENCER,
    RANGOS_MORA,
    EstadoPago,
    dias_de_mora,
    estado_vencimiento,
    rango_mora,
)
from apps.costos import selectors as costos
from apps.costos.models import CostoProyecto, PagoProveedorAplicacion
from apps.egresos import selectors as egresos
from apps.egresos.models import Egreso, FacturaEgreso
from apps.facturacion.models import DocumentoCobro, DocumentoCobroProyecto
from apps.recaudos import selectors as recaudos
from apps.recaudos.models import Recaudo, RecaudoAplicacion

CERO = Decimal("0.00")
COBRAR, PAGAR = "COBRAR", "PAGAR"
COSTO, EGRESO = "COSTO", "EGRESO"  # de dónde sale una obligación por pagar
ORDENES = ("valor", "antiguedad", "vencimiento")
DIAS_FLUJO = 30  # horizonte de la alerta "en los próximos 30 días sale más de lo que entra"


# --- Obligaciones (un formato para los dos lados) ---------------------------------------------------------------


def _obligacion(
    *, lado, id, empresa, documento, descripcion, tercero, tercero_nombre, proyecto, proyecto_ref, fecha,
    vencimiento, total, pagado, saldo, hoy, por_confirmar=False, origen="",
) -> dict:  # fmt: skip
    dias = dias_de_mora(vencimiento, hoy)
    estado = estado_vencimiento(saldo, vencimiento, hoy)
    return {
        "por_confirmar": por_confirmar,
        "lado": lado,
        "origen": origen,
        "id": id,
        "empresa": empresa,
        "documento": documento,
        "descripcion": descripcion,
        "tercero": tercero,
        "tercero_nombre": tercero_nombre,
        "proyecto": proyecto,
        "proyecto_referencia": proyecto_ref,
        "fecha": fecha,
        "vencimiento": vencimiento,
        "total": total,
        "pagado": pagado,
        "saldo": saldo,
        "estado": estado,
        "dias": dias,
        "rango": rango_mora(dias) if saldo > 0 else None,
        "antiguedad": (hoy - fecha).days,
    }


def _filtrar_base(qs, filtros: dict, *, campo_fecha: str, campo_tercero: str, buscar: list[str], filtro_proyecto=None):
    qs = filtrar_por_empresa(qs, filtros.get("empresa"))
    if filtros.get("proyecto"):
        qs = filtro_proyecto(qs, filtros["proyecto"]) if filtro_proyecto else qs.filter(proyecto_id=filtros["proyecto"])
    if filtros.get("tercero"):
        qs = qs.filter(**{campo_tercero: filtros["tercero"]})
    if filtros.get("desde"):
        qs = qs.filter(**{f"{campo_fecha}__gte": filtros["desde"]})
    if filtros.get("hasta"):
        qs = qs.filter(**{f"{campo_fecha}__lte": filtros["hasta"]})
    for palabra in (filtros.get("q") or "").split():
        condicion = Q()
        for campo in buscar:
            condicion |= Q(**{f"{campo}__icontains": palabra})
        qs = qs.filter(condicion)
    return qs


def documentos_del_proyecto(qs, proyecto):
    """Documentos del proyecto, también los consolidados donde no es el principal (D-26). Un documento es una sola
    deuda del cliente: en «Por cobrar» se muestra completo aunque cubra varios trabajos.

    Con subconsulta (no con unión) para no duplicar las sumas de `con_saldo`."""
    return qs.filter(pk__in=DocumentoCobro.objects.cubren_proyecto(proyecto))


def _filtrar_estado(items: list[dict], filtros: dict) -> list[dict]:
    """Sin `estado` se muestra lo pendiente; `estado=PAGADO` muestra lo ya pagado. `rango` = edad de la mora."""
    estado, rango = filtros.get("estado"), filtros.get("rango")
    if estado:
        items = [i for i in items if i["estado"] == estado]
    else:
        items = [i for i in items if i["saldo"] > 0]
    if rango:
        items = [i for i in items if i["rango"] == rango]
    return items


def por_cobrar(filtros: dict, hoy: datetime.date) -> list[dict]:
    """Facturas y cuentas de cobro emitidas, con saldo y estado. `filtros`: ver `views.leer_filtros`."""
    qs = recaudos.con_saldo(
        DocumentoCobro.objects.filter(estado=DocumentoCobro.Estado.EMITIDO).select_related(
            "empresa", "proyecto__cliente"
        )
    )
    qs = _filtrar_base(
        qs,
        filtros,
        campo_fecha="fecha_emision",
        campo_tercero="proyecto__cliente_id",
        buscar=["numero", "proyecto__cliente__nombre", "proyecto__referencia", "proyecto__descripcion"],
        filtro_proyecto=documentos_del_proyecto,
    )
    items = [
        _obligacion(
            lado=COBRAR,
            id=d.pk,
            empresa=d.empresa.codigo,
            documento=d.numero,
            descripcion=d.proyecto.descripcion,
            tercero=d.proyecto.cliente_id,
            tercero_nombre=d.proyecto.cliente.nombre,
            proyecto=d.proyecto_id,
            proyecto_ref=d.proyecto.referencia,
            fecha=d.fecha_emision,
            vencimiento=d.fecha_vencimiento,
            total=d.total,
            pagado=d.cubierto,
            saldo=d.saldo,
            hoy=hoy,
        )
        for d in qs
    ]
    return _filtrar_estado(items, filtros)


def por_pagar(filtros: dict, hoy: datetime.date, con_egresos: bool = True) -> list[dict]:
    """Lo que se debe a proveedores, con saldo y estado: costos de trabajos (vencimiento = fecha + días de crédito,
    TODO P-34) y, si `con_egresos`, facturas de proveedores por gastos de la empresa (T-56)."""
    qs = costos.con_saldo(
        CostoProyecto.objects.filter(activo=True).select_related("empresa", "proveedor", "proyecto", "categoria")
    )
    qs = _filtrar_base(
        qs,
        filtros,
        campo_fecha="fecha",
        campo_tercero="proveedor_id",
        buscar=["descripcion", "numero_documento", "proveedor__nombre", "proyecto__referencia"],
    )
    items = [
        _obligacion(
            lado=PAGAR,
            id=c.pk,
            empresa=c.empresa.codigo,
            documento=c.numero_documento,
            descripcion=c.descripcion or c.categoria.nombre,
            tercero=c.proveedor_id,
            tercero_nombre=c.proveedor.nombre,
            proyecto=c.proyecto_id,
            proyecto_ref=c.proyecto.referencia if c.proyecto else "",
            fecha=c.fecha,
            vencimiento=costos.fecha_vencimiento(c.fecha, c.proveedor),
            total=c.valor,
            pagado=c.pagado,
            saldo=c.saldo,
            hoy=hoy,
            por_confirmar=c.por_confirmar,
            origen=COSTO,
        )
        for c in qs
    ]
    if con_egresos and not filtros.get("proyecto"):
        items += _facturas_egreso(filtros, hoy)
    return _filtrar_estado(items, filtros)


def _facturas_egreso(filtros: dict, hoy: datetime.date) -> list[dict]:
    """Facturas de proveedores vigentes que no son de un trabajo (T-56), en el formato de «Por pagar»."""
    qs = egresos.facturas_con_saldo(
        FacturaEgreso.objects.filter(activo=True).select_related("empresa", "proveedor", "categoria")
    )
    qs = _filtrar_base(
        qs,
        filtros,
        campo_fecha="fecha_emision",
        campo_tercero="proveedor_id",
        buscar=["numero", "concepto", "proveedor__nombre", "categoria__nombre"],
    )
    return [
        _obligacion(
            lado=PAGAR,
            id=f.pk,
            empresa=f.empresa.codigo,
            documento=f.numero,
            descripcion=f.concepto or f.categoria.nombre,
            tercero=f.proveedor_id,
            tercero_nombre=f.proveedor.nombre,
            proyecto=None,
            proyecto_ref=f.categoria.nombre,
            fecha=f.fecha_emision,
            vencimiento=f.fecha_vencimiento,
            total=f.total,
            pagado=f.pagado,
            saldo=f.saldo,
            hoy=hoy,
            origen=EGRESO,
        )
        for f in qs
    ]


def ordenar(items: list[dict], orden: str) -> list[dict]:
    """valor: mayor saldo primero · antiguedad: más viejo primero · vencimiento: el más próximo/vencido primero."""
    if orden == "antiguedad":
        return sorted(items, key=lambda i: (-i["antiguedad"], -i["saldo"]))
    if orden == "vencimiento":
        return sorted(items, key=lambda i: (i["vencimiento"] is None, i["vencimiento"] or datetime.date.max))
    return sorted(items, key=lambda i: (-i["saldo"], i["tercero_nombre"]))


# --- Resúmenes --------------------------------------------------------------------------------------------------


def confirmados(items: list[dict]) -> list[dict]:
    """Sin lo "por confirmar" (B-9): es lo que entra en saldos, edades, ranking, alertas y proyección."""
    return [i for i in items if not i["por_confirmar"]]


def totales(items: list[dict]) -> dict:
    t = defaultdict(lambda: CERO)
    por_confirmar = [i for i in items if i["por_confirmar"] and i["saldo"] > 0]
    items = confirmados(items)
    for i in items:
        t["saldo"] += i["saldo"]
        t["total"] += i["total"]
        t["pagado"] += i["pagado"]
        if i["estado"] == EstadoPago.VENCIDO:
            t["vencido"] += i["saldo"]
        elif i["estado"] == EstadoPago.POR_VENCER:
            t["por_vencer"] += i["saldo"]
        elif i["estado"] == EstadoPago.AL_DIA:
            t["al_dia"] += i["saldo"]
        elif i["estado"] == EstadoPago.SIN_FECHA:
            t["sin_fecha"] += i["saldo"]
    claves = ("saldo", "total", "pagado", "vencido", "por_vencer", "al_dia", "sin_fecha")
    pendientes = [i for i in items if i["saldo"] > 0]
    return {
        **{k: t[k] for k in claves},
        "cantidad": len(pendientes),
        "vencidos": sum(1 for i in pendientes if i["estado"] == EstadoPago.VENCIDO),
        "terceros": len({i["tercero"] for i in pendientes}),
        "por_confirmar": sum((i["saldo"] for i in por_confirmar), CERO),
        "por_confirmar_cantidad": len(por_confirmar),
    }


def edades(items: list[dict]) -> list[dict]:
    """Saldo pendiente por rango de mora (AL_DIA incluye lo que no tiene fecha)."""
    grupos = {
        codigo: {"codigo": codigo, "etiqueta": etiqueta, "saldo": CERO, "cantidad": 0}
        for codigo, etiqueta, _d, _h in RANGOS_MORA
    }
    for i in confirmados(items):
        if i["saldo"] > 0:
            g = grupos[i["rango"]]
            g["saldo"] += i["saldo"]
            g["cantidad"] += 1
    return list(grupos.values())


def por_tercero(items: list[dict], orden: str = "valor", limite: int | None = None) -> list[dict]:
    """Ranking de clientes (o proveedores): saldo, vencido, documentos, mora máxima y próximo vencimiento."""
    grupos: dict[int, dict] = {}
    for i in confirmados(items):
        if i["saldo"] <= 0:
            continue
        g = grupos.setdefault(
            i["tercero"],
            {
                "tercero": i["tercero"],
                "nombre": i["tercero_nombre"],
                "saldo": CERO,
                "vencido": CERO,
                "documentos": 0,
                "dias_max": None,
                "antiguedad_max": 0,
                "proximo_vencimiento": None,
            },
        )
        g["saldo"] += i["saldo"]
        g["documentos"] += 1
        g["antiguedad_max"] = max(g["antiguedad_max"], i["antiguedad"])
        if i["estado"] == EstadoPago.VENCIDO:
            g["vencido"] += i["saldo"]
        if i["dias"] is not None:
            g["dias_max"] = i["dias"] if g["dias_max"] is None else max(g["dias_max"], i["dias"])
            v = i["vencimiento"]
            if g["proximo_vencimiento"] is None or v < g["proximo_vencimiento"]:
                g["proximo_vencimiento"] = v
    filas = list(grupos.values())
    if orden == "antiguedad":
        filas.sort(key=lambda g: (-g["antiguedad_max"], -g["saldo"]))
    elif orden == "vencimiento":
        filas.sort(key=lambda g: (g["proximo_vencimiento"] is None, g["proximo_vencimiento"] or datetime.date.max))
    else:
        filas.sort(key=lambda g: (-g["saldo"], g["nombre"]))
    return filas[:limite] if limite else filas


def _inicio_de_mes(fecha: datetime.date, atras: int) -> datetime.date:
    mes = fecha.month - 1 - atras
    return datetime.date(fecha.year + mes // 12, mes % 12 + 1, 1)


def parte_del_proyecto(valor: Decimal, parte: Decimal, subtotal: Decimal) -> Decimal:
    """Porción de `valor` que es de un trabajo dentro de un documento consolidado (D-26): valor × parte / subtotal."""
    if not subtotal or parte == subtotal:
        return valor
    return (valor * parte / subtotal).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def _flujo_de_proyecto(docs, entradas, proyecto) -> tuple[dict, dict]:
    """Facturado y recaudado por mes de UN trabajo: de cada documento solo cuenta la parte de ese trabajo; los cobros
    sin documento (B-3) cuentan completos."""
    partes = dict(DocumentoCobroProyecto.objects.filter(proyecto_id=proyecto).values_list("documento_id", "valor"))
    facturado: dict = defaultdict(lambda: CERO)
    for d in docs.filter(pk__in=list(partes)).only("fecha_emision", "total", "subtotal"):
        mes = d.fecha_emision.replace(day=1)
        facturado[mes] += parte_del_proyecto(d.total, partes[d.pk], d.subtotal)
    recaudado: dict = defaultdict(lambda: CERO)
    filas = entradas.filter(documento_id__in=list(partes)).values_list(
        "recaudo__fecha", "valor_aplicado", "documento_id", "documento__subtotal"
    )
    for fecha, valor, doc, subtotal in filas:
        recaudado[fecha.replace(day=1)] += parte_del_proyecto(valor, partes[doc], subtotal)
    for fecha, valor in entradas.filter(proyecto_id=proyecto).values_list("recaudo__fecha", "valor_aplicado"):
        recaudado[fecha.replace(day=1)] += valor
    return facturado, recaudado


def flujo_mensual(filtros: dict, hoy: datetime.date, meses: int = 6, con_egresos: bool = True) -> list[dict]:
    """Por mes: facturado, recaudado (dinero que entró), costos causados, pagado (dinero que salió a proveedores de
    trabajos) y egresos (dinero que salió por lo demás, E10-4; la retención de un pago no es dinero que salió).

    Se calcula con las aplicaciones (dinero de cada pago a cada documento o costo) para poder filtrar por proyecto:
    Σ aplicaciones de un pago = valor del pago (RF-04). Solo registros vigentes.
    """
    desde = _inicio_de_mes(hoy, meses - 1)
    empresa, proyecto = filtros.get("empresa"), filtros.get("proyecto")
    cliente, proveedor = filtros.get("cliente"), filtros.get("proveedor")

    docs = filtrar_por_empresa(
        DocumentoCobro.objects.filter(estado=DocumentoCobro.Estado.EMITIDO, fecha_emision__gte=desde), empresa
    )
    entradas = filtrar_por_empresa(
        RecaudoAplicacion.objects.filter(recaudo__activo=True, recaudo__fecha__gte=desde).exclude(
            recaudo__medio=Recaudo.Medio.CANJE
        ),
        empresa,
        "recaudo__empresa",
    )
    gastos = filtrar_por_empresa(CostoProyecto.objects.filter(activo=True, fecha__gte=desde), empresa)
    salidas = filtrar_por_empresa(
        PagoProveedorAplicacion.objects.filter(pago__activo=True, pago__fecha__gte=desde), empresa, "pago__empresa"
    )
    if proyecto:
        gastos = gastos.filter(proyecto_id=proyecto)
        salidas = salidas.filter(costo__proyecto_id=proyecto)
    if cliente:
        docs = docs.filter(proyecto__cliente_id=cliente)
        entradas = entradas.filter(recaudo__cliente_id=cliente)
    if proveedor:
        gastos = gastos.filter(proveedor_id=proveedor)
        salidas = salidas.filter(pago__proveedor_id=proveedor)
    otros = filtrar_por_empresa(Egreso.objects.filter(activo=True, fecha__gte=desde), empresa)
    if proveedor:
        otros = otros.filter(proveedor_id=proveedor)
    if proyecto or cliente or not con_egresos:
        otros = otros.none()  # un egreso no es de un trabajo ni de un cliente

    def por_mes(qs, campo_fecha, campo_valor):
        filas = qs.annotate(mes=TruncMonth(campo_fecha)).values("mes").annotate(t=Sum(campo_valor))
        return {f["mes"]: f["t"] or CERO for f in filas}

    if proyecto:
        facturado, recaudado = _flujo_de_proyecto(docs, entradas, proyecto)
    else:
        facturado = por_mes(docs, "fecha_emision", "total")
        recaudado = por_mes(entradas, "recaudo__fecha", "valor_aplicado")
    series = {
        "facturado": facturado,
        "recaudado": recaudado,
        "costos": por_mes(gastos, "fecha", "valor"),
        "pagado": por_mes(salidas, "pago__fecha", "valor"),
        "egresos": por_mes(otros, "fecha", "valor"),
    }
    resultado = []
    for atras in range(meses - 1, -1, -1):
        mes = _inicio_de_mes(hoy, atras)
        resultado.append({"mes": mes, **{k: v.get(mes, CERO) for k, v in series.items()}})
    return resultado


def alertas(cobrar: list[dict], pagar: list[dict], hoy: datetime.date) -> list[dict]:
    """Avisos para anticiparse. `nivel`: peligro | alerta | info. `filtro` dice a qué vista llevar."""
    avisos = []
    pagar = confirmados(pagar)

    def agregar(nivel, lado, uno, varios, items, filtro):
        if items:
            n = len(items)
            avisos.append(
                {
                    "nivel": nivel,
                    "lado": lado,
                    "texto": f"{n} {uno if n == 1 else varios}",
                    "cantidad": n,
                    "valor": sum((i["saldo"] for i in items), CERO),
                    "filtro": filtro,
                }
            )

    def con(items, estado=None, rango=None):
        return [i for i in items if i["saldo"] > 0 and estado in (None, i["estado"]) and rango in (None, i["rango"])]

    pronto = f"en los próximos {DIAS_POR_VENCER} días"
    vencido = {"estado": EstadoPago.VENCIDO}
    por_vencer = {"estado": EstadoPago.POR_VENCER}
    agregar(
        "peligro",
        COBRAR,
        "documento lleva más de 90 días sin pagarse",
        "documentos llevan más de 90 días sin pagarse",
        con(cobrar, rango="MAS_90"),
        {"rango": "MAS_90"},
    )
    agregar(
        "alerta",
        COBRAR,
        "documento vencido por cobrar",
        "documentos vencidos por cobrar",
        con(cobrar, EstadoPago.VENCIDO),
        vencido,
    )
    agregar(
        "info",
        COBRAR,
        f"documento por cobrar vence {pronto}",
        f"documentos por cobrar vencen {pronto}",
        con(cobrar, EstadoPago.POR_VENCER),
        por_vencer,
    )
    agregar(
        "peligro",
        PAGAR,
        "pago vencido a proveedores",
        "pagos vencidos a proveedores",
        con(pagar, EstadoPago.VENCIDO),
        vencido,
    )
    agregar(
        "alerta",
        PAGAR,
        f"pago a proveedores vence {pronto}",
        f"pagos a proveedores vencen {pronto}",
        con(pagar, EstadoPago.POR_VENCER),
        por_vencer,
    )
    agregar(
        "info",
        PAGAR,
        "costo no tiene fecha de pago acordada",
        "costos no tienen fecha de pago acordada",
        con(pagar, EstadoPago.SIN_FECHA),
        {"estado": EstadoPago.SIN_FECHA},
    )

    # Anticipación: lo que vence (o ya venció) en los próximos 30 días, a cada lado.
    p = proyeccion(cobrar, pagar, hoy)
    entra, sale = p["entra"], p["sale"]
    if sale > entra:
        avisos.append(
            {
                "nivel": "alerta",
                "lado": "AMBOS",
                "texto": f"En los próximos {DIAS_FLUJO} días hay más por pagar que por cobrar",
                "cantidad": 0,
                "valor": sale - entra,
                "filtro": {},
            }
        )
    return avisos


def proyeccion(cobrar: list[dict], pagar: list[dict], hoy: datetime.date) -> dict:
    """Lo que vence (o ya venció) hasta dentro de 30 días: lo que debería entrar y lo que debería salir."""
    limite = hoy + datetime.timedelta(days=DIAS_FLUJO)

    def suma(items):
        return sum(
            (i["saldo"] for i in items if i["saldo"] > 0 and i["vencimiento"] and i["vencimiento"] <= limite), CERO
        )

    entra, sale = suma(cobrar), suma(confirmados(pagar))
    return {"dias": DIAS_FLUJO, "entra": entra, "sale": sale, "neto": entra - sale}


# --- Movimientos de una obligación -------------------------------------------------------------------------------


def movimientos_documento(documento: DocumentoCobro) -> list[dict]:
    filas = documento.aplicaciones.select_related("recaudo__cuenta").order_by("recaudo__fecha", "id")
    return [
        {
            "id": a.recaudo_id,
            "fecha": a.recaudo.fecha,
            "valor": a.valor_aplicado,
            "retenciones": a.retencion_fuente + a.retencion_ica + a.otras_deducciones,
            "cuenta": a.recaudo.cuenta.nombre if a.recaudo.cuenta else a.recaudo.get_medio_display(),
            "referencia": a.recaudo.referencia,
            "activo": a.recaudo.activo,
        }
        for a in filas
    ]


def movimientos_costo(costo: CostoProyecto) -> list[dict]:
    filas = costo.aplicaciones.select_related("pago__cuenta").order_by("pago__fecha", "id")
    return [
        {
            "id": a.pago_id,
            "fecha": a.pago.fecha,
            "valor": a.valor,
            "retenciones": a.retencion_fuente + a.retencion_ica,
            "cuenta": a.pago.cuenta.nombre if a.pago.cuenta else "",
            "referencia": a.pago.referencia,
            "activo": a.pago.activo,
        }
        for a in filas
    ]


def movimientos_factura_egreso(factura: FacturaEgreso) -> list[dict]:
    filas = factura.pagos.select_related("cuenta").order_by("fecha", "id")
    return [
        {
            "id": e.pk,
            "fecha": e.fecha,
            "valor": e.valor,
            "retenciones": e.retencion,
            "cuenta": e.cuenta.nombre if e.cuenta else "Otro medio",
            "referencia": e.referencia,
            "activo": e.activo,
        }
        for e in filas
    ]


def con_saldo_corrido(total: Decimal, movimientos: list[dict]) -> list[dict]:
    """Agrega a cada movimiento el saldo que quedó después de él (los anulados no restan)."""
    saldo = total
    for m in movimientos:
        if m["activo"]:
            saldo -= m["valor"] + m["retenciones"]
        m["saldo_despues"] = saldo
    return movimientos
