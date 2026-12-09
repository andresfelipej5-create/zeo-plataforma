"""Cotizaciones: lo que se le propone al cliente antes de hacer el trabajo.

Basado en 'Ejemplo Cotizacion.xlsx' (hoja OP1 e INVENTARIO).
Los totales se calculan en apps/cotizaciones/services.py (no en el frontend).
"""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class Cotizacion(ModeloBase):
    class Estado(models.TextChoices):
        BORRADOR = "BORRADOR", "Borrador"
        ENVIADA = "ENVIADA", "Enviada"
        APROBADA = "APROBADA", "Aprobada"
        RECHAZADA = "RECHAZADA", "Rechazada"
        ANULADA = "ANULADA", "Anulada"
        REEMPLAZADA = "REEMPLAZADA", "Reemplazada por otra versión"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="cotizaciones")
    numero = models.CharField(max_length=30, help_text="Consecutivo. Formato por confirmar (ver DECISIONS.md).")
    fecha = models.DateField()
    cliente = models.ForeignKey("terceros.Cliente", on_delete=models.PROTECT, related_name="cotizaciones")
    contacto = models.ForeignKey(
        "terceros.ContactoCliente", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    referencia = models.CharField(max_length=150, blank=True, help_text="Marca/proyecto del cliente (REFF).")
    trabajo = models.CharField(max_length=200, blank=True, help_text="JOB: p. ej. 'Fotos set estudio'.")
    territorio = models.CharField(max_length=80, blank=True)
    tiempo = models.CharField(max_length=80, blank=True)
    medios = models.CharField(max_length=80, blank=True)
    concepto_general = models.CharField(max_length=200, blank=True)
    estado = models.CharField(max_length=12, choices=Estado.choices, default=Estado.BORRADOR)
    version = models.PositiveSmallIntegerField(default=1)
    version_anterior = models.ForeignKey(
        "self",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="versiones_siguientes",
        help_text="Cotización aprobada que esta versión ajusta (D-32). Al aprobar esta, aquella queda reemplazada.",
    )
    validez_dias = models.PositiveSmallIntegerField(default=30)
    plazo_pago_dias = models.PositiveSmallIntegerField(default=30)
    sumar_retenciones = models.BooleanField(
        default=False,
        help_text="Cuando el cliente pide 'súmele las retenciones para que llegue el neto'.",
    )
    # Copia de los porcentajes vigentes al crear la cotización
    pct_iva = models.DecimalField(max_digits=7, decimal_places=5)
    pct_rte_fte = models.DecimalField(max_digits=7, decimal_places=5)
    pct_rte_ica = models.DecimalField(max_digits=7, decimal_places=5)
    # Totales calculados por el servicio
    subtotal = models.DecimalField(**DINERO, default=0)
    valor_rte_fte = models.DecimalField(**DINERO, default=0)
    valor_rte_ica = models.DecimalField(**DINERO, default=0)
    total_antes_iva = models.DecimalField(**DINERO, default=0)
    valor_iva = models.DecimalField(**DINERO, default=0)
    total = models.DecimalField(**DINERO, default=0)
    fecha_aprobacion = models.DateField(null=True, blank=True)
    condiciones = models.TextField(blank=True, help_text="Jornada, horas extra, día de viaje, etc.")
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "cotización"
        verbose_name_plural = "cotizaciones"
        constraints = [
            models.UniqueConstraint(fields=["empresa", "numero"], name="cotizacion_numero_unico_por_empresa"),
            models.CheckConstraint(condition=models.Q(subtotal__gte=0), name="cotizacion_subtotal_no_negativo"),
            models.CheckConstraint(
                condition=~models.Q(estado="APROBADA") | models.Q(fecha_aprobacion__isnull=False),
                name="cotizacion_aprobada_tiene_fecha",
            ),
        ]
        indexes = [models.Index(fields=["empresa", "estado", "fecha"])]

    def __str__(self):
        return f"{self.empresa} {self.numero}"


class CotizacionItem(ModeloBase):
    """Línea de la cotización. Incluye el lado de costo (quién pone el equipo o
    servicio y cuánto cuesta), que hoy vive en la hoja INVENTARIO de cada cotización."""

    class Fuente(models.TextChoices):
        PROPIO = "PROPIO", "Equipo/recurso propio"
        PROVEEDOR = "PROVEEDOR", "Proveedor"

    cotizacion = models.ForeignKey(Cotizacion, on_delete=models.CASCADE, related_name="items")
    orden = models.PositiveSmallIntegerField(default=0)
    categoria = models.ForeignKey("catalogos.CategoriaConcepto", on_delete=models.PROTECT, related_name="+")
    descripcion = models.CharField(max_length=200)
    cantidad = models.DecimalField(max_digits=8, decimal_places=2, default=1)
    dias = models.DecimalField(
        max_digits=6, decimal_places=2, default=1, help_text="Duración en días. Informativo: no multiplica el valor."
    )
    dias_viaje = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=0,
        help_text="Días de viaje: cada uno se cobra al 50 % de la tarifa (D-31).",
    )
    valor_unitario = models.DecimalField(**DINERO)
    valor_total = models.DecimalField(**DINERO, default=0)
    fuente = models.CharField(max_length=10, choices=Fuente.choices, blank=True)
    proveedor = models.ForeignKey(
        "terceros.Proveedor", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    costo_unitario_estimado = models.DecimalField(**DINERO, null=True, blank=True)
    notas = models.CharField(max_length=200, blank=True, help_text="Accesorios: cables, trípodes...")

    class Meta:
        ordering = ["cotizacion", "orden", "id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(cantidad__gt=0), name="item_cantidad_positiva"),
            models.CheckConstraint(condition=models.Q(valor_unitario__gte=0), name="item_unitario_no_negativo"),
            models.CheckConstraint(
                condition=~models.Q(fuente="PROVEEDOR") | models.Q(proveedor__isnull=False),
                name="item_proveedor_si_fuente_proveedor",
            ),
        ]

    def __str__(self):
        return self.descripcion
