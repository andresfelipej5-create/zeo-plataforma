"""Catálogos configurables: categorías de concepto, cuentas y parámetros tributarios."""

from django.db import models

from apps.core.models import ModeloBase


class CategoriaConcepto(ModeloBase):
    """Conceptos por los que se cobra y se paga: transporte, asistencia, equipo,
    postproducción, fotos, video, espacio... Es una tabla (no columnas fijas) para
    poder agregar conceptos nuevos (p. ej. impresión/obra) sin cambiar el modelo."""

    codigo = models.CharField(max_length=20, unique=True)
    nombre = models.CharField(max_length=80)
    orden = models.PositiveSmallIntegerField(default=0)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["orden", "nombre"]
        verbose_name = "categoría de concepto"
        verbose_name_plural = "categorías de concepto"

    def __str__(self):
        return self.nombre


class CuentaBancaria(ModeloBase):
    """Cuenta donde entra o de donde sale el dinero (hoy: BC y RAPPI)."""

    codigo = models.CharField(max_length=20, unique=True)
    nombre = models.CharField(max_length=80)
    entidad = models.CharField(max_length=80, blank=True)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["codigo"]
        verbose_name = "cuenta bancaria"
        verbose_name_plural = "cuentas bancarias"

    def __str__(self):
        return self.nombre


class ParametroTributario(ModeloBase):
    """Porcentajes con vigencia (IVA, retención en la fuente, ReteICA).

    Se guardan con fecha de vigencia para que un cambio de tarifa no altere
    cotizaciones ni facturas ya emitidas (que guardan su propia copia del %)."""

    class Codigo(models.TextChoices):
        IVA = "IVA", "IVA"
        # Lo que los clientes le retienen a ZËO/JB (cotización, facturación y recaudos).
        RTE_FTE = "RTE_FTE", "Retención en la fuente"
        RTE_ICA = "RTE_ICA", "Retención de ICA"
        # Lo que ZËO les retiene a sus proveedores por servicios (D-39): depende de si el proveedor declara renta.
        RF_SERV_D = "RF_SERV_D", "Retención a proveedores: servicios, declarante"
        RF_SERV_ND = "RF_SERV_ND", "Retención a proveedores: servicios, no declarante"

    codigo = models.CharField(max_length=10, choices=Codigo.choices)
    porcentaje = models.DecimalField(max_digits=7, decimal_places=5, help_text="0.19 = 19 %")
    base_minima = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Base mínima a partir de la cual aplica. Vacío = sin confirmar.",
    )
    vigente_desde = models.DateField()
    vigente_hasta = models.DateField(null=True, blank=True)
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["codigo", "-vigente_desde"]
        constraints = [
            models.UniqueConstraint(fields=["codigo", "vigente_desde"], name="parametro_codigo_vigencia_unico"),
            models.CheckConstraint(
                condition=models.Q(porcentaje__gte=0) & models.Q(porcentaje__lt=1),
                name="parametro_porcentaje_rango",
            ),
        ]
        verbose_name = "parámetro tributario"
        verbose_name_plural = "parámetros tributarios"

    def __str__(self):
        return f"{self.codigo} {self.porcentaje} desde {self.vigente_desde}"
