"""Recaudo: dinero que entra de los clientes y a qué documentos se aplica."""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class Recaudo(ModeloBase):
    """Un ingreso al banco. Puede pagar varios documentos (p. ej. ZEO89,90,91,92)."""

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="recaudos")
    cliente = models.ForeignKey("terceros.Cliente", on_delete=models.PROTECT, related_name="recaudos")
    fecha = models.DateField()
    valor_recibido = models.DecimalField(**DINERO)
    cuenta = models.ForeignKey("catalogos.CuentaBancaria", on_delete=models.PROTECT, related_name="+")
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        constraints = [models.CheckConstraint(condition=models.Q(valor_recibido__gt=0), name="recaudo_valor_positivo")]
        indexes = [models.Index(fields=["empresa", "fecha"])]


class RecaudoAplicacion(ModeloBase):
    """Parte de un recaudo aplicada a un documento, con las retenciones que el
    cliente descontó. Saldo del documento = total − Σ(aplicado + retenciones + otras)."""

    recaudo = models.ForeignKey(Recaudo, on_delete=models.CASCADE, related_name="aplicaciones")
    documento = models.ForeignKey("facturacion.DocumentoCobro", on_delete=models.PROTECT, related_name="aplicaciones")
    valor_aplicado = models.DecimalField(**DINERO, help_text="Dinero que entró al banco por este documento.")
    retencion_fuente = models.DecimalField(**DINERO, default=0)
    retencion_ica = models.DecimalField(**DINERO, default=0)
    otras_deducciones = models.DecimalField(**DINERO, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["recaudo", "documento"], name="aplicacion_recaudo_documento_unica"),
            models.CheckConstraint(
                condition=models.Q(
                    valor_aplicado__gte=0, retencion_fuente__gte=0, retencion_ica__gte=0, otras_deducciones__gte=0
                ),
                name="aplicacion_recaudo_no_negativa",
            ),
        ]
