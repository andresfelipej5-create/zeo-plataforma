"""Consultas de lectura de cotizaciones (historial y resumen)."""

from decimal import Decimal

from django.db.models import Count, QuerySet, Sum

from .models import Cotizacion

CERO = Decimal("0.00")


def resumen_cotizaciones(queryset: QuerySet[Cotizacion]) -> dict:
    """Cuántas cotizaciones hay en cada estado y por cuánto (total con IVA), sobre las ya filtradas.

    `tasa_aprobacion` = aprobadas / (aprobadas + rechazadas), en porcentaje entero; None si aún no hay respuestas.
    Las anuladas no cuentan en "cotizado" (no se ofrecieron de verdad), ni las reemplazadas por otra versión (D-32):
    así un trabajo ajustado no se cuenta dos veces.
    """
    filas = queryset.order_by().values("estado").annotate(cantidad=Count("id"), valor=Sum("total"))
    por_estado = {estado: {"cantidad": 0, "valor": CERO} for estado in Cotizacion.Estado.values}
    for fila in filas:
        por_estado[fila["estado"]] = {"cantidad": fila["cantidad"], "valor": fila["valor"] or CERO}

    E = Cotizacion.Estado
    aprobadas = por_estado[E.APROBADA]["cantidad"]
    respondidas = aprobadas + por_estado[E.RECHAZADA]["cantidad"]
    vigentes = [e for e in Cotizacion.Estado.values if e not in (E.ANULADA, E.REEMPLAZADA)]
    return {
        "por_estado": {e: {"cantidad": d["cantidad"], "valor": str(d["valor"])} for e, d in por_estado.items()},
        "total_cantidad": sum(d["cantidad"] for d in por_estado.values()),
        "valor_cotizado": str(sum((por_estado[e]["valor"] for e in vigentes), CERO)),
        "valor_aprobado": str(por_estado[E.APROBADA]["valor"]),
        "tasa_aprobacion": round(aprobadas * 100 / respondidas) if respondidas else None,
    }
