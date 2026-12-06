"""Costos de los proyectos (hoja PROV) y pagos a proveedores."""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class CostoProyecto(ModeloBase):
    """Lo que se le debe a un proveedor por un proyecto, por concepto.
    Una fila del Excel con desglose en varias categorías se guarda como varias filas."""

    proyecto = models.ForeignKey(
        "proyectos.Proyecto",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="costos",
        help_text="Vacío solo en datos importados que no se pudieron enlazar.",
    )
    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="costos")
    proveedor = models.ForeignKey("terceros.Proveedor", on_delete=models.PROTECT, related_name="costos")
    categoria = models.ForeignKey("catalogos.CategoriaConcepto", on_delete=models.PROTECT, related_name="+")
    descripcion = models.CharField(max_length=200, blank=True)
    valor = models.DecimalField(**DINERO)
    fecha = models.DateField(help_text="Fecha del servicio; base para calcular el vencimiento.")
    numero_documento = models.CharField(max_length=40, blank=True, help_text="Cuenta de cobro o factura.")
    notas = models.TextField(blank=True)
    origen_importacion = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "costo de proyecto"
        verbose_name_plural = "costos de proyectos"
        constraints = [models.CheckConstraint(condition=models.Q(valor__gte=0), name="costo_valor_no_negativo")]
        indexes = [models.Index(fields=["proveedor", "fecha"]), models.Index(fields=["empresa", "fecha"])]


class PagoProveedor(ModeloBase):
    """Un pago hecho a un proveedor. Puede cubrir varios costos (consolidado mensual)."""

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="pagos_proveedor")
    proveedor = models.ForeignKey("terceros.Proveedor", on_delete=models.PROTECT, related_name="pagos")
    fecha = models.DateField()
    valor = models.DecimalField(**DINERO)
    cuenta = models.ForeignKey(
        "catalogos.CuentaBancaria", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    referencia = models.CharField(max_length=80, blank=True)
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "pago a proveedor"
        verbose_name_plural = "pagos a proveedores"
        constraints = [models.CheckConstraint(condition=models.Q(valor__gt=0), name="pago_prov_valor_positivo")]


class PagoProveedorAplicacion(ModeloBase):
    """Cuánto de un pago se aplica a cada costo. Saldo del costo = valor − Σ aplicaciones."""

    pago = models.ForeignKey(PagoProveedor, on_delete=models.CASCADE, related_name="aplicaciones")
    costo = models.ForeignKey(CostoProyecto, on_delete=models.PROTECT, related_name="aplicaciones")
    valor = models.DecimalField(**DINERO)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["pago", "costo"], name="aplicacion_pago_costo_unica"),
            models.CheckConstraint(condition=models.Q(valor__gt=0), name="aplicacion_prov_valor_positivo"),
        ]
