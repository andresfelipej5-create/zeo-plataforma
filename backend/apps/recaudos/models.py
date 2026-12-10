"""Recaudo: dinero que entra de los clientes y a qué documentos (o trabajos sin documento) se aplica."""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class Recaudo(ModeloBase):
    """Un pago de un cliente. Puede cubrir varios documentos (p. ej. ZEO89,90,91,92).

    `medio` (B-3, A-16): la mayoría entra al banco; algunos trabajos se cobraron en efectivo sin factura o en canje
    (D-12). La cuenta es opcional en la base porque el histórico tiene ingresos sin cuenta (los de JB no tienen
    libro de caja); el servicio la exige para BANCO al registrar desde la plataforma.
    """

    class Medio(models.TextChoices):
        BANCO = "BANCO", "Banco"
        EFECTIVO = "EFECTIVO", "Efectivo"
        CANJE = "CANJE", "Canje"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="recaudos")
    cliente = models.ForeignKey("terceros.Cliente", on_delete=models.PROTECT, related_name="recaudos")
    fecha = models.DateField()
    valor_recibido = models.DecimalField(**DINERO)
    medio = models.CharField(max_length=8, choices=Medio.choices, default=Medio.BANCO)
    cuenta = models.ForeignKey(
        "catalogos.CuentaBancaria", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    referencia = models.CharField(max_length=80, blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(
        default=True, help_text="False = anulado: sus aplicaciones dejan de contar y los saldos vuelven."
    )
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["-fecha", "-id"]
        constraints = [models.CheckConstraint(condition=models.Q(valor_recibido__gt=0), name="recaudo_valor_positivo")]
        indexes = [models.Index(fields=["empresa", "fecha"])]


class RecaudoAplicacion(ModeloBase):
    """Parte de un recaudo aplicada a un documento, con las retenciones que el cliente descontó.
    Saldo del documento = total − Σ(aplicado + retenciones + otras).

    Un trabajo cobrado sin factura (efectivo o canje, D-12) no tiene documento: la aplicación va directo al
    proyecto (B-3). Cada aplicación tiene documento **o** proyecto, nunca los dos.
    """

    recaudo = models.ForeignKey(Recaudo, on_delete=models.CASCADE, related_name="aplicaciones")
    documento = models.ForeignKey(
        "facturacion.DocumentoCobro", null=True, blank=True, on_delete=models.PROTECT, related_name="aplicaciones"
    )
    proyecto = models.ForeignKey(
        "proyectos.Proyecto",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="recaudos_directos",
        help_text="Solo para trabajos cobrados sin documento (efectivo sin factura o canje).",
    )
    valor_aplicado = models.DecimalField(**DINERO, help_text="Dinero que entró por este documento o trabajo.")
    retencion_fuente = models.DecimalField(**DINERO, default=0)
    retencion_ica = models.DecimalField(**DINERO, default=0)
    otras_deducciones = models.DecimalField(**DINERO, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["recaudo", "documento"], name="aplicacion_recaudo_documento_unica"),
            models.UniqueConstraint(
                fields=["recaudo", "proyecto"],
                condition=models.Q(proyecto__isnull=False),
                name="aplicacion_recaudo_proyecto_unica",
            ),
            models.CheckConstraint(
                condition=models.Q(documento__isnull=False, proyecto__isnull=True)
                | models.Q(documento__isnull=True, proyecto__isnull=False),
                name="aplicacion_documento_o_proyecto",
            ),
            models.CheckConstraint(
                condition=models.Q(
                    valor_aplicado__gte=0, retencion_fuente__gte=0, retencion_ica__gte=0, otras_deducciones__gte=0
                ),
                name="aplicacion_recaudo_no_negativa",
            ),
        ]
