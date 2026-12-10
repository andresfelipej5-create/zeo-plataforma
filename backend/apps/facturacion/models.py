"""Documentos de cobro: factura electrónica (ZËO) o cuenta de cobro (JB)."""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class DocumentoCobroQuerySet(models.QuerySet):
    def cubren_proyecto(self, proyecto):
        """Ids de los documentos que cubren el proyecto: como principal o dentro de un consolidado (D-26)."""
        return self.filter(models.Q(proyecto_id=proyecto) | models.Q(reparto__proyecto_id=proyecto)).values("pk")


class DocumentoCobro(ModeloBase):
    """La fecha de emisión es la 'fecha de radicado' del Excel. La factura se
    emite en la DIAN; aquí solo se registra (número y, a futuro, CUFE)."""

    class Tipo(models.TextChoices):
        FACTURA = "FACTURA", "Factura electrónica"
        CUENTA_COBRO = "CUENTA_COBRO", "Cuenta de cobro"

    class Estado(models.TextChoices):
        EMITIDO = "EMITIDO", "Emitido"
        ANULADO = "ANULADO", "Anulado"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="documentos_cobro")
    proyecto = models.ForeignKey("proyectos.Proyecto", on_delete=models.PROTECT, related_name="documentos_cobro")
    tipo = models.CharField(max_length=12, choices=Tipo.choices)
    numero = models.CharField(max_length=30, help_text="Normalizado: ZEO124, CC005.")
    estado = models.CharField(max_length=8, choices=Estado.choices, default=Estado.EMITIDO)
    fecha_emision = models.DateField()
    dias_pago = models.PositiveSmallIntegerField(help_text="Copia del plazo al emitir.")
    fecha_vencimiento = models.DateField()
    subtotal = models.DecimalField(**DINERO)
    valor_iva = models.DecimalField(**DINERO, default=0)
    total = models.DecimalField(**DINERO)
    rte_fte_esperada = models.DecimalField(**DINERO, default=0)
    rte_ica_esperada = models.DecimalField(**DINERO, default=0)
    cufe = models.CharField(
        max_length=120,
        blank=True,
        help_text="Código único de la factura electrónica (se lee del XML de la DIAN, E5-3).",
    )
    notas = models.TextField(blank=True)
    origen_importacion = models.CharField(max_length=120, blank=True)
    reemplazado_por = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="reemplaza",
        help_text="Solo en anulados: el documento que lo reemplazó (p. ej. una factura anulada y emitida de nuevo).",
    )

    objects = DocumentoCobroQuerySet.as_manager()

    class Meta:
        ordering = ["-fecha_emision", "-id"]
        verbose_name = "documento de cobro"
        verbose_name_plural = "documentos de cobro"
        constraints = [
            # B-2: la DIAN garantiza que el número de una factura no se repite; las cuentas de cobro del histórico
            # sí repiten números (el servicio lo permite solo con confirmación y antes del corte, D-37).
            models.UniqueConstraint(
                fields=["empresa", "tipo", "numero"],
                condition=models.Q(tipo="FACTURA"),
                name="factura_numero_unico",
            ),
            # E5-3: una factura electrónica (su CUFE) se registra una sola vez.
            models.UniqueConstraint(fields=["cufe"], condition=~models.Q(cufe=""), name="documento_cufe_unico"),
            models.CheckConstraint(
                condition=models.Q(reemplazado_por__isnull=True) | models.Q(estado="ANULADO"),
                name="solo_anulado_tiene_reemplazo",
            ),
            models.CheckConstraint(
                condition=~models.Q(reemplazado_por=models.F("id")), name="documento_no_se_reemplaza_a_si_mismo"
            ),
            models.CheckConstraint(
                condition=models.Q(total=models.F("subtotal") + models.F("valor_iva")),
                name="documento_total_cuadra",
            ),
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0, valor_iva__gte=0), name="documento_valores_no_negativos"
            ),
            models.CheckConstraint(
                condition=models.Q(fecha_vencimiento__gte=models.F("fecha_emision")),
                name="documento_vencimiento_posterior",
            ),
        ]
        indexes = [
            models.Index(fields=["empresa", "fecha_emision"]),
            models.Index(fields=["fecha_vencimiento"]),
            models.Index(fields=["empresa", "tipo", "numero"]),
        ]

    def __str__(self):
        return self.numero


class DocumentoCobroProyecto(ModeloBase):
    """Qué parte del documento corresponde a cada proyecto (D-26).

    Todo documento tiene al menos una fila: la de su proyecto principal (`DocumentoCobro.proyecto`). Una factura
    mensual consolidada (p. ej. ZEO119: 4 trabajos del mismo cliente) tiene una fila por trabajo. La suma de las
    filas es el subtotal del documento (lo garantiza `services.registrar_documento`). Lo facturado de un proyecto
    sale de aquí, nunca del subtotal completo del documento.
    """

    documento = models.ForeignKey(DocumentoCobro, on_delete=models.PROTECT, related_name="reparto")
    proyecto = models.ForeignKey("proyectos.Proyecto", on_delete=models.PROTECT, related_name="documentos_cubiertos")
    valor = models.DecimalField(**DINERO, help_text="Parte del subtotal (antes de IVA) que es de este proyecto.")

    class Meta:
        ordering = ["documento", "id"]
        verbose_name = "proyecto del documento"
        verbose_name_plural = "proyectos del documento"
        constraints = [
            models.UniqueConstraint(fields=["documento", "proyecto"], name="reparto_proyecto_unico"),
            models.CheckConstraint(condition=models.Q(valor__gt=0), name="reparto_valor_positivo"),
        ]
