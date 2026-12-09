"""Consultas de costos y cuentas por pagar (E4-1, E4-3). Los saldos se calculan, no se guardan (DATABASE.md §3).

Saldo de un costo = valor − Σ (dinero aplicado + retenciones practicadas, B-4) de pagos **vigentes** (un pago anulado
deja de contar). `pagado` es lo que bajó del saldo (dinero + retenciones); `retenido`, solo las retenciones.
Por confirmar (B-9): costos que el Excel da por pagados sin un egreso que lo pruebe (marca
`pagado_segun_excel_sin_egreso`). Conservan su saldo, pero el "por pagar" los muestra aparte hasta que se resuelvan.
Regla que depende de una pregunta abierta, aislada aquí:
  - P-34: vencimiento sin días de crédito (pago mensual / cuando el cliente pague) → `fecha_vencimiento()`
Cuántos días antes algo está "por vencer" (7, D-19): `DIAS_POR_VENCER` en `apps/core/vencimientos.py` (común a
cartera y proveedores).
"""

import datetime
from collections import defaultdict
from decimal import Decimal

from django.db.models import DecimalField, F, Q, Sum, Value
from django.db.models.functions import Coalesce

from apps.core.revision import PAGADO_SIN_EGRESO, anotar_marca
from apps.core.vencimientos import DIAS_POR_VENCER, EstadoPago, estado_vencimiento
from apps.terceros.models import Proveedor

from .models import CostoProyecto

CERO = Decimal("0.00")

__all__ = ["DIAS_POR_VENCER", "EstadoPago"]  # el umbral (D-19) vive en apps/core/vencimientos.py


def _suma(expresion):
    return Coalesce(
        Sum(expresion, filter=Q(aplicaciones__pago__activo=True)),
        Value(CERO, output_field=DecimalField(max_digits=14, decimal_places=2)),
    )


def con_saldo(queryset):
    """Anota en cada costo `pagado` (dinero + retenciones de pagos vigentes), `retenido`, `saldo` (valor − pagado)
    y `por_confirmar` (B-9)."""
    a = "aplicaciones__"
    queryset = queryset.annotate(
        pagado=_suma(F(f"{a}valor") + F(f"{a}retencion_fuente") + F(f"{a}retencion_ica")),
        retenido=_suma(F(f"{a}retencion_fuente") + F(f"{a}retencion_ica")),
    ).annotate(saldo=F("valor") - F("pagado"))
    return anotar_marca(queryset, PAGADO_SIN_EGRESO, "por_confirmar")


def pagado_de(costo: CostoProyecto) -> Decimal:
    """Lo que bajó del saldo de un costo (dinero + retenciones), consultado en la base (para validar dentro de una
    transacción)."""
    t = costo.aplicaciones.filter(pago__activo=True).aggregate(
        valor=Sum("valor"), fte=Sum("retencion_fuente"), ica=Sum("retencion_ica")
    )
    return sum((v or CERO for v in t.values()), CERO)


def fecha_vencimiento(fecha: datetime.date, proveedor: Proveedor) -> datetime.date | None:
    """Vencimiento de un costo = fecha del servicio + días de crédito del proveedor (BUSINESS_PROCESSES.md P4, D-04).

    TODO(P-34): para proveedores sin días de crédito (pago "mensual" o "cuando el cliente pague") no hay regla
    acordada: el costo queda "sin fecha de pago" y no entra en vencidos. Confirmar con Johan.
    """
    if proveedor.dias_credito is None:
        return None
    return fecha + datetime.timedelta(days=proveedor.dias_credito)


def estado_pago(saldo: Decimal, vencimiento: datetime.date | None, hoy: datetime.date) -> str:
    """Igual para costos y cartera: ver `apps/core/vencimientos.py`."""
    return estado_vencimiento(saldo, vencimiento, hoy)


def resumen_costos(queryset) -> dict:
    """Totales de una lista de costos (ya anotada con `con_saldo`): valor, pagado y saldo."""
    valores = list(queryset.values_list("valor", "pagado"))
    valor = sum((v for v, _ in valores), CERO)
    pagado = sum((p for _, p in valores), CERO)
    return {"cantidad": len(valores), "valor": valor, "pagado": pagado, "saldo": valor - pagado}


def cuentas_por_pagar(queryset, hoy: datetime.date) -> dict:
    """Lo que se debe, agrupado por proveedor (E4-3). `queryset`: costos anotados con `con_saldo`.

    Cada proveedor trae su saldo, lo vencido, lo que vence pronto y el próximo vencimiento. Ordenado por lo vencido
    y luego por saldo, para que lo urgente salga primero. Lo "por confirmar" (B-9) va aparte: no suma al saldo, ni a
    lo vencido; un proveedor que solo tiene costos por confirmar aparece con saldo 0 y su `por_confirmar`.
    """
    pendientes = queryset.filter(activo=True, saldo__gt=0).select_related("proveedor")
    grupos: dict[int, dict] = {}
    totales = defaultdict(lambda: CERO)
    for costo in pendientes:
        prov = costo.proveedor
        vence = fecha_vencimiento(costo.fecha, prov)
        estado = estado_pago(costo.saldo, vence, hoy)
        g = grupos.setdefault(
            prov.pk,
            {
                "proveedor": prov.pk,
                "proveedor_nombre": prov.nombre,
                "condicion_pago": prov.get_condicion_pago_display() if prov.condicion_pago else "",
                "dias_credito": prov.dias_credito,
                "costos": 0,
                "saldo": CERO,
                "vencido": CERO,
                "por_vencer": CERO,
                "sin_fecha": CERO,
                "por_confirmar": CERO,
                "proximo_vencimiento": None,
            },
        )
        g["costos"] += 1
        if costo.por_confirmar:
            g["por_confirmar"] += costo.saldo
            totales["por_confirmar"] += costo.saldo
            continue
        g["saldo"] += costo.saldo
        totales["saldo"] += costo.saldo
        if estado == EstadoPago.VENCIDO:
            g["vencido"] += costo.saldo
            totales["vencido"] += costo.saldo
        elif estado == EstadoPago.POR_VENCER:
            g["por_vencer"] += costo.saldo
            totales["por_vencer"] += costo.saldo
        elif estado == EstadoPago.SIN_FECHA:
            g["sin_fecha"] += costo.saldo
            totales["sin_fecha"] += costo.saldo
        if vence and (g["proximo_vencimiento"] is None or vence < g["proximo_vencimiento"]):
            g["proximo_vencimiento"] = vence
    proveedores = sorted(
        grupos.values(), key=lambda g: (-g["vencido"], -g["saldo"], -g["por_confirmar"], g["proveedor_nombre"])
    )
    return {
        "hoy": hoy,
        "dias_por_vencer": DIAS_POR_VENCER,
        "saldo": totales["saldo"],
        "vencido": totales["vencido"],
        "por_vencer": totales["por_vencer"],
        "sin_fecha": totales["sin_fecha"],
        "por_confirmar": totales["por_confirmar"],
        "proveedores": proveedores,
    }
