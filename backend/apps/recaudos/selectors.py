"""Consultas de cartera por cobrar (E6-2). Los saldos se calculan, no se guardan (DATABASE.md §3).

Saldo de un documento = total − Σ (valor aplicado + retención fuente + retención ICA + otras deducciones) de los
recaudos **vigentes**. Las retenciones bajan el saldo pero no son dinero recibido.
"""

from decimal import Decimal

from django.db.models import DecimalField, F, Q, Sum, Value
from django.db.models.functions import Coalesce

from apps.facturacion.models import DocumentoCobro

CERO = Decimal("0.00")
VIGENTE = Q(aplicaciones__recaudo__activo=True)


def _suma(expresion):
    return Coalesce(
        Sum(expresion, filter=VIGENTE), Value(CERO, output_field=DecimalField(max_digits=14, decimal_places=2))
    )


def con_saldo(queryset):
    """Anota `recibido` (dinero), `retenido` (retenciones + otras deducciones), `cubierto` y `saldo`.

    También `retenido_fte` y `retenido_ica` para sugerir el pago sin consultar cada documento.
    """
    a = "aplicaciones__"
    return queryset.annotate(
        recibido=_suma(F(f"{a}valor_aplicado")),
        retenido=_suma(F(f"{a}retencion_fuente") + F(f"{a}retencion_ica") + F(f"{a}otras_deducciones")),
        retenido_fte=_suma(F(f"{a}retencion_fuente")),
        retenido_ica=_suma(F(f"{a}retencion_ica")),
    ).annotate(cubierto=F("recibido") + F("retenido"), saldo=F("total") - F("recibido") - F("retenido"))


def cubierto_de(documento: DocumentoCobro) -> dict:
    """Lo aplicado a un documento en la base (para validar dentro de una transacción)."""
    t = documento.aplicaciones.filter(recaudo__activo=True).aggregate(
        recibido=Sum("valor_aplicado"),
        fte=Sum("retencion_fuente"),
        ica=Sum("retencion_ica"),
        otras=Sum("otras_deducciones"),
    )
    t = {k: v or CERO for k, v in t.items()}
    t["total"] = t["recibido"] + t["fte"] + t["ica"] + t["otras"]
    return t


def cobrado_directo_de(proyecto) -> Decimal:
    """Lo cobrado a un trabajo sin documento (efectivo sin factura o canje, B-3), en recaudos vigentes."""
    total = proyecto.recaudos_directos.filter(recaudo__activo=True).aggregate(t=Sum("valor_aplicado"))["t"]
    return total or CERO


def sugerencia_de_pago(documento: DocumentoCobro, ya: dict | None = None) -> dict:
    """Lo que se espera recibir para dejar el documento en cero (RF-61): retenciones pendientes y el resto en dinero.

    Las retenciones esperadas vienen del documento (TODO(P-07) en facturación); aquí solo se descuenta lo ya retenido.
    `ya` (total, fte, ica): lo ya cubierto, si viene anotado por `con_saldo`; si no, se consulta.
    """
    if ya is None:
        ya = cubierto_de(documento)
    saldo = documento.total - ya["total"]
    if saldo <= 0:
        return {"saldo": CERO, "valor_aplicado": CERO, "retencion_fuente": CERO, "retencion_ica": CERO}
    fte = min(max(documento.rte_fte_esperada - ya["fte"], CERO), saldo)
    ica = min(max(documento.rte_ica_esperada - ya["ica"], CERO), saldo - fte)
    return {"saldo": saldo, "valor_aplicado": saldo - fte - ica, "retencion_fuente": fte, "retencion_ica": ica}
