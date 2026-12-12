"""Cálculos del control tributario, siempre con la lista de documentos de origen (trazabilidad).

Todo se calcula de lo que ya está en la plataforma (no se copia nada):
- IVA generado: facturas emitidas (`facturacion.DocumentoCobro`, por fecha de emisión). Las anuladas no cuentan; su
  reemplazo sí (así una factura anulada y emitida de nuevo no suma dos veces). En la plataforma no hay notas crédito:
  la anulación es el único ajuste de una factura (P-88).
- IVA recaudado: la parte del IVA que cubre cada pago (`recaudos.RecaudoAplicacion` vigente). Un pago parcial lleva
  IVA en proporción, salvo que se haya elegido otro reparto (D-28): todo el IVA primero o el IVA al final. El pago que
  completa la factura lleva el resto exacto (sin centavos sueltos). Un pago cubre lo que entró más lo que el cliente
  retuvo: la retención baja la plata que llega, no el IVA que se cobró.
- IVA descontable: IVA de las facturas de compra de Egresos (`egresos.FacturaEgreso`), con su revisión.
- Retenciones a favor: lo que los clientes retuvieron al pagar (recaudos). Retenciones practicadas: lo que la empresa
  les retuvo a sus proveedores (`costos.PagoProveedorAplicacion`) y en los egresos que pagan facturas (`Egreso`).

Las causaciones exactas (p. ej. art. 429 E.T.: el IVA de un servicio se causa con la factura, la terminación del
servicio o el pago, lo que ocurra primero) solo se pueden reflejar con lo que la plataforma registra; los cobros sin
factura de una empresa responsable de IVA se señalan para revisión en lugar de suponer un IVA.
"""

import datetime
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Q

from apps.costos.models import CostoProyecto, PagoProveedorAplicacion
from apps.egresos.models import Egreso, FacturaEgreso
from apps.facturacion.models import DocumentoCobro
from apps.recaudos.models import RecaudoAplicacion
from apps.recaudos.selectors import con_saldo

from . import reglas
from .models import AsignacionIvaRecaudo, ObligacionTributaria, RevisionIvaCompra, VerificacionRetencion

CERO = Decimal("0.00")
CENTAVO = Decimal("0.01")
EMITIDO = DocumentoCobro.Estado.EMITIDO


def q(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


def tarifa(parte: Decimal, base: Decimal) -> Decimal | None:
    """Tarifa implícita (fracción con 4 decimales): sirve para mostrar, nunca para calcular un impuesto."""
    return (parte / base).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP) if base else None


# --- IVA generado -------------------------------------------------------------------------------------------------


def iva_generado(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    docs = (
        DocumentoCobro.objects.filter(empresa=empresa, fecha_emision__range=(desde, hasta))
        .select_related("proyecto__cliente")
        .order_by("fecha_emision", "id")
    )
    vigentes, anulados = [], []
    por_tarifa: dict[str, dict] = {}
    for d in docs:
        fila = {
            "id": d.pk,
            "numero": d.numero,
            "tipo": d.tipo,
            "cliente": d.proyecto.cliente.nombre,
            "fecha": d.fecha_emision,
            "vencimiento": d.fecha_vencimiento,
            "subtotal": d.subtotal,
            "iva": d.valor_iva,
            "total": d.total,
            "tarifa": tarifa(d.valor_iva, d.subtotal),
            "estado": d.estado,
        }
        if d.estado != EMITIDO:
            anulados.append(fila)
            continue
        vigentes.append(fila)
        clave = "Sin IVA" if d.valor_iva == 0 else f"{(fila['tarifa'] * 100).quantize(Decimal('1'))} %"
        grupo = por_tarifa.setdefault(clave, {"tarifa": clave, "base": CERO, "iva": CERO, "cantidad": 0})
        grupo["base"] += d.subtotal
        grupo["iva"] += d.valor_iva
        grupo["cantidad"] += 1
    gravadas = [f for f in vigentes if f["iva"] > 0]
    return {
        "ventas": sum((f["subtotal"] for f in vigentes), CERO),
        "base_gravada": sum((f["subtotal"] for f in gravadas), CERO),
        "iva": sum((f["iva"] for f in vigentes), CERO),
        "documentos": vigentes,
        "anulados": anulados,
        "por_tarifa": sorted(por_tarifa.values(), key=lambda g: g["tarifa"]),
    }


# --- IVA recaudado y pendiente de recaudo ------------------------------------------------------------------------


def cubierto(a: RecaudoAplicacion) -> Decimal:
    return a.valor_aplicado + a.retencion_fuente + a.retencion_ica + a.otras_deducciones


def asignar_iva(documento_ids) -> dict[int, Decimal]:
    """IVA que cubre cada aplicación vigente de los documentos dados, en orden de fecha (ver el encabezado)."""
    aplicaciones = (
        RecaudoAplicacion.objects.filter(documento_id__in=documento_ids, recaudo__activo=True)
        .select_related("recaudo", "documento", "asignacion_iva")
        .order_by("documento_id", "recaudo__fecha", "id")
    )
    resultado: dict[int, Decimal] = {}
    estado: dict[int, dict] = {}
    for a in aplicaciones:
        doc = a.documento
        e = estado.setdefault(doc.pk, {"iva": doc.valor_iva, "base": doc.subtotal, "cubierto": CERO})
        c = cubierto(a)
        modo = getattr(getattr(a, "asignacion_iva", None), "modo", AsignacionIvaRecaudo.Modo.PROPORCIONAL)
        if e["cubierto"] + c >= doc.total:
            iva = e["iva"]  # el pago que completa la factura lleva el resto exacto
        elif modo == AsignacionIvaRecaudo.Modo.IVA_PRIMERO:
            iva = min(c, e["iva"])
        elif modo == AsignacionIvaRecaudo.Modo.IVA_AL_FINAL:
            iva = max(c - e["base"], CERO)
        else:
            iva = q(c * doc.valor_iva / doc.total) if doc.total else CERO
        iva = min(max(iva, CERO), e["iva"])
        e["iva"] -= iva
        e["base"] = max(e["base"] - (c - iva), CERO)
        e["cubierto"] += c
        resultado[a.pk] = iva
    return resultado


def iva_recaudado(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    en_rango = RecaudoAplicacion.objects.filter(
        recaudo__empresa=empresa, recaudo__activo=True, recaudo__fecha__range=(desde, hasta)
    )
    con_documento = en_rango.filter(documento__isnull=False, documento__valor_iva__gt=0).select_related(
        "recaudo__cliente", "documento", "asignacion_iva"
    )
    asignado = asignar_iva(con_documento.values("documento_id"))
    filas = []
    for a in con_documento.order_by("recaudo__fecha", "id"):
        filas.append(
            {
                "aplicacion": a.pk,
                "recaudo": a.recaudo_id,
                "fecha": a.recaudo.fecha,
                "cliente": a.recaudo.cliente.nombre,
                "documento_id": a.documento_id,
                "documento": a.documento.numero,
                "total_documento": a.documento.total,
                "iva_documento": a.documento.valor_iva,
                "recibido": a.valor_aplicado,
                "cubierto": cubierto(a),
                "iva": asignado.get(a.pk, CERO),
                "modo": getattr(getattr(a, "asignacion_iva", None), "modo", AsignacionIvaRecaudo.Modo.PROPORCIONAL),
            }
        )
    # Cobros sin factura de una empresa que cobra IVA (B-3): la plataforma no sabe si llevaban IVA.
    sin_factura = [
        {
            "fecha": a.recaudo.fecha,
            "proyecto": a.proyecto.referencia,
            "valor": a.valor_aplicado,
            "medio": a.recaudo.medio,
        }
        for a in en_rango.filter(proyecto__isnull=False).select_related("recaudo", "proyecto")
    ]
    return {
        "iva": sum((f["iva"] for f in filas), CERO),
        "recibido": sum((f["recibido"] for f in filas), CERO),
        "pagos": filas,
        "sin_factura": sin_factura if empresa.responsable_iva else [],
    }


def iva_por_recaudar(empresa, hasta: datetime.date | None = None) -> dict:
    """IVA de las facturas emitidas que todavía tienen saldo (fotografía de hoy; `hasta` limita la emisión)."""
    docs = con_saldo(
        DocumentoCobro.objects.filter(empresa=empresa, estado=EMITIDO, valor_iva__gt=0).select_related(
            "proyecto__cliente"
        )
    ).filter(saldo__gt=0)
    if hasta:
        docs = docs.filter(fecha_emision__lte=hasta)
    docs = list(docs.order_by("fecha_vencimiento", "id"))
    asignado = asignar_iva([d.pk for d in docs])
    por_doc: dict[int, Decimal] = defaultdict(lambda: CERO)
    for a in RecaudoAplicacion.objects.filter(pk__in=asignado.keys()).values("pk", "documento_id"):
        por_doc[a["documento_id"]] += asignado[a["pk"]]
    filas = [
        {
            "id": d.pk,
            "numero": d.numero,
            "cliente": d.proyecto.cliente.nombre,
            "fecha": d.fecha_emision,
            "vencimiento": d.fecha_vencimiento,
            "total": d.total,
            "saldo": d.saldo,
            "iva": d.valor_iva,
            "iva_pendiente": d.valor_iva - por_doc[d.pk],
        }
        for d in docs
    ]
    return {"iva_pendiente": sum((f["iva_pendiente"] for f in filas), CERO), "documentos": filas}


# --- IVA descontable ------------------------------------------------------------------------------------------------


def estado_iva_compra(factura: FacturaEgreso) -> str:
    revision = getattr(factura, "revision_iva", None)
    if revision:
        return revision.estado
    # Sin revisión: potencialmente descontable si es factura electrónica con IVA (art. 771-2 E.T. exige soporte).
    return RevisionIvaCompra.Estado.POTENCIAL if factura.cufe else RevisionIvaCompra.Estado.PENDIENTE


def _fecha_descuento(factura: FacturaEgreso) -> datetime.date:
    revision = getattr(factura, "revision_iva", None)
    return revision.periodo_descuento if revision and revision.periodo_descuento else factura.fecha_emision


def iva_descontable(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    facturas = FacturaEgreso.objects.filter(empresa=empresa, activo=True, iva__gt=0).select_related(
        "proveedor", "categoria", "revision_iva"
    )
    # El periodo se toma de la revisión si se movió (art. 496); se filtra en Python por esa fecha efectiva.
    candidatas = facturas.filter(
        Q(fecha_emision__range=(desde, hasta)) | Q(revision_iva__periodo_descuento__range=(desde, hasta))
    )
    filas, por_estado = [], defaultdict(lambda: CERO)
    for f in candidatas.order_by("fecha_emision", "id"):
        fecha = _fecha_descuento(f)
        if not desde <= fecha <= hasta:
            continue
        estado = estado_iva_compra(f)
        revision = getattr(f, "revision_iva", None)
        por_estado[estado] += f.iva
        filas.append(
            {
                "id": f.pk,
                "numero": f.numero,
                "proveedor": f.proveedor.nombre,
                "nit": f.proveedor.numero_documento,
                "concepto": f.concepto,
                "categoria": f.categoria.nombre,
                "fecha": f.fecha_emision,
                "periodo_descuento": fecha,
                "subtotal": f.subtotal,
                "iva": f.iva,
                "total": f.total,
                "electronica": bool(f.cufe),
                "estado": estado,
                "revisada": revision is not None,
                "motivo": revision.motivo if revision else "",
            }
        )
    E = RevisionIvaCompra.Estado
    return {
        "procedente": por_estado[E.VALIDADO],
        "potencial": por_estado[E.POTENCIAL],
        "pendiente": por_estado[E.PENDIENTE],
        "no_descontable": por_estado[E.NO_DESCONTABLE] + por_estado[E.RECHAZADO],
        "total_iva_compras": sum(por_estado.values(), CERO),
        "facturas": filas,
    }


# --- Retenciones ----------------------------------------------------------------------------------------------------


def retenciones_recibidas(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    """Lo que los clientes le retuvieron a la empresa al pagarle: posibles anticipos de impuestos, no deudas."""
    apps = (
        RecaudoAplicacion.objects.filter(
            recaudo__empresa=empresa, recaudo__activo=True, recaudo__fecha__range=(desde, hasta)
        )
        .filter(Q(retencion_fuente__gt=0) | Q(retencion_ica__gt=0) | Q(otras_deducciones__gt=0))
        .select_related("recaudo__cliente", "documento", "proyecto", "verificacion_retencion")
        .order_by("recaudo__fecha", "id")
    )
    filas = []
    for a in apps:
        v = getattr(a, "verificacion_retencion", None)
        doc = a.documento
        c = cubierto(a)
        base = q(c * doc.subtotal / doc.total) if doc and doc.total else a.valor_aplicado
        rete_iva = v.retencion_iva if v else CERO
        filas.append(
            {
                "aplicacion": a.pk,
                "fecha": a.recaudo.fecha,
                "periodo": a.recaudo.fecha.replace(day=1),
                "cliente": a.recaudo.cliente.nombre,
                "nit_cliente": a.recaudo.cliente.numero_documento,
                "documento_id": doc.pk if doc else None,
                "documento": doc.numero if doc else (a.proyecto.referencia if a.proyecto else ""),
                "valor_facturado": doc.total if doc else None,
                "iva": doc.valor_iva if doc else CERO,
                "base": base,
                "retencion_fuente": a.retencion_fuente,
                "retencion_ica": a.retencion_ica,
                "retencion_iva": rete_iva,
                "otras_sin_clasificar": a.otras_deducciones - rete_iva,
                "tarifa_fuente": tarifa(a.retencion_fuente, base),
                "tarifa_ica": tarifa(a.retencion_ica, base),
                "neto_recibido": a.valor_aplicado,
                "estado": v.estado if v else VerificacionRetencion.Estado.PENDIENTE,
                "soporte": v.soporte if v else "",
            }
        )
    fte = sum((f["retencion_fuente"] for f in filas), CERO)
    ica = sum((f["retencion_ica"] for f in filas), CERO)
    iva = sum((f["retencion_iva"] for f in filas), CERO)
    return {
        "fuente": fte,
        "ica": ica,
        "iva": iva,
        "otras_sin_clasificar": sum((f["otras_sin_clasificar"] for f in filas), CERO),
        "total": fte + ica + iva,
        "sin_verificar": sum(1 for f in filas if f["estado"] == VerificacionRetencion.Estado.PENDIENTE),
        "retenciones": filas,
    }


def _estado_retencion_del_mes(empresa, mes: datetime.date, cache: dict) -> str:
    if mes not in cache:
        o = ObligacionTributaria.objects.filter(
            empresa=empresa, impuesto="RETEFUENTE", activo=True, periodo_inicio__lte=mes, periodo_fin__gte=mes
        ).first()
        cache[mes] = estado_obligacion(o)["estado"] if o else "SIN_OBLIGACION"
    return cache[mes]


def retenciones_practicadas(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    """Lo que la empresa les retuvo a otros al pagarles: dinero de la DIAN (o del municipio) que debe declarar y
    pagar."""
    filas, cache = [], {}
    pagos = (
        PagoProveedorAplicacion.objects.filter(
            pago__empresa=empresa, pago__activo=True, pago__fecha__range=(desde, hasta)
        )
        .filter(Q(retencion_fuente__gt=0) | Q(retencion_ica__gt=0))
        .select_related("pago__proveedor", "costo__categoria")
        .order_by("pago__fecha", "id")
    )
    for a in pagos:
        base = a.valor + a.retencion_fuente + a.retencion_ica  # los costos no llevan IVA aparte
        filas.append(
            {
                "origen": "COSTO",
                "id": a.pk,
                "fecha": a.pago.fecha,
                "periodo": a.pago.fecha.replace(day=1),
                "beneficiario": a.pago.proveedor.nombre,
                "identificacion": a.pago.proveedor.numero_documento,
                "documento": a.costo.numero_documento or a.costo.descripcion,
                "concepto": a.costo.categoria.nombre,
                "base": base,
                "retencion_fuente": a.retencion_fuente,
                "retencion_ica": a.retencion_ica,
                "tarifa_fuente": tarifa(a.retencion_fuente, base),
                "estado": _estado_retencion_del_mes(empresa, a.pago.fecha.replace(day=1), cache),
            }
        )
    egresos = (
        Egreso.objects.filter(empresa=empresa, activo=True, retencion__gt=0, fecha__range=(desde, hasta))
        .select_related("proveedor", "factura", "categoria")
        .order_by("fecha", "id")
    )
    for e in egresos:
        bruto = e.valor + e.retencion
        base = q(bruto * e.factura.subtotal / e.factura.total) if e.factura and e.factura.total else bruto
        filas.append(
            {
                "origen": "EGRESO",
                "id": e.pk,
                "fecha": e.fecha,
                "periodo": e.fecha.replace(day=1),
                "beneficiario": e.proveedor.nombre if e.proveedor else e.beneficiario,
                "identificacion": e.proveedor.numero_documento if e.proveedor else "",
                "documento": e.factura.numero if e.factura else e.concepto,
                "concepto": e.categoria.nombre,
                "base": base,
                # El egreso guarda una sola retención (T-56): se cuenta como retención en la fuente.
                "retencion_fuente": e.retencion,
                "retencion_ica": CERO,
                "tarifa_fuente": tarifa(e.retencion, base),
                "estado": _estado_retencion_del_mes(empresa, e.fecha.replace(day=1), cache),
            }
        )
    filas.sort(key=lambda f: (f["fecha"], f["origen"], f["id"]))
    fte = sum((f["retencion_fuente"] for f in filas), CERO)
    ica = sum((f["retencion_ica"] for f in filas), CERO)
    return {"fuente": fte, "ica": ica, "total": fte + ica, "retenciones": filas}


# --- Ingresos y gastos (base aproximada de renta e ICA) -------------------------------------------------------------

CATEGORIAS_FUERA_DE_RENTA = ("IMPUESTOS", "RETIROS", "CREDITOS")


def ingresos(empresa, desde: datetime.date, hasta: datetime.date) -> Decimal:
    """Ventas antes de IVA (facturas y cuentas de cobro emitidas)."""
    return sum(
        DocumentoCobro.objects.filter(empresa=empresa, estado=EMITIDO, fecha_emision__range=(desde, hasta)).values_list(
            "subtotal", flat=True
        ),
        CERO,
    )


def costos_y_gastos(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    """Costos y gastos registrados (aproximación). Sin impuestos, retiros personales ni cuotas de créditos; los pagos de
    facturas de compra no se suman dos veces (se cuenta la factura antes de IVA, no su pago)."""
    costos = sum(
        CostoProyecto.objects.filter(empresa=empresa, activo=True, fecha__range=(desde, hasta)).values_list(
            "valor", flat=True
        ),
        CERO,
    )
    compras = sum(
        FacturaEgreso.objects.filter(empresa=empresa, activo=True, fecha_emision__range=(desde, hasta)).values_list(
            "subtotal", flat=True
        ),
        CERO,
    )
    gastos = sum(
        Egreso.objects.filter(empresa=empresa, activo=True, factura__isnull=True, fecha__range=(desde, hasta))
        .exclude(categoria__codigo__in=CATEGORIAS_FUERA_DE_RENTA)
        .values_list("valor", flat=True),
        CERO,
    )
    return {"costos_trabajos": costos, "compras": compras, "gastos": gastos, "total": costos + compras + gastos}


# --- Estado de una obligación ---------------------------------------------------------------------------------------

DIAS_PROXIMA = 15


def pagado(o: ObligacionTributaria) -> Decimal:
    return sum((p.valor for p in o.pagos.all() if p.activo), CERO)


def estado_obligacion(
    o: ObligacionTributaria, hoy: datetime.date | None = None, estimado: Decimal | None = None
) -> dict:
    """Estado a la vista: PAGADA, DECLARADA, POR_VERIFICAR, VENCIDA, PROXIMA, PENDIENTE o SIN_FECHA.

    Pagada = declarada (o estimada) y con pagos que la cubren; una declaración en cero cuenta como cumplida."""
    hoy = hoy or datetime.date.today()
    total_pagado = pagado(o)
    referencia = o.valor_declarado if o.valor_declarado is not None else estimado
    if o.estado == o.Estado.DECLARADA and referencia is not None and total_pagado >= referencia:
        estado = "PAGADA"
    elif o.estado == o.Estado.POR_VERIFICAR:
        estado = "POR_VERIFICAR"
    elif o.estado == o.Estado.DECLARADA:
        estado = "DECLARADA"
    elif o.fecha_vencimiento is None:
        estado = "SIN_FECHA"
    elif o.fecha_vencimiento < hoy:
        estado = "VENCIDA"
    elif (o.fecha_vencimiento - hoy).days <= DIAS_PROXIMA:
        estado = "PROXIMA"
    else:
        estado = "PENDIENTE"
    if estado == "DECLARADA" and o.fecha_vencimiento and o.fecha_vencimiento < hoy:
        estado = "VENCIDA"  # declarada pero sin pagar después del plazo
    saldo = max((referencia or CERO) - total_pagado, CERO)
    return {"estado": estado, "pagado": total_pagado, "referencia": referencia, "saldo": saldo}


def regla_iva_general(fecha: datetime.date):
    return reglas.regla("IVA_GENERAL", fecha)
