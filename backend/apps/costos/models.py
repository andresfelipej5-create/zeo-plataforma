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
    empresa = models.ForeignKey(
        "core.Empresa",
        on_delete=models.PROTECT,
        related_name="costos",
        help_text="La que paga (B-5): por defecto la del proyecto; ZËO paga costos de trabajos de JB (D-13).",
    )
    proveedor = models.ForeignKey("terceros.Proveedor", on_delete=models.PROTECT, related_name="costos")
    categoria = models.ForeignKey("catalogos.CategoriaConcepto", on_delete=models.PROTECT, related_name="+")
    descripcion = models.CharField(max_length=200, blank=True)
    valor = models.DecimalField(**DINERO)
    fecha = models.DateField(help_text="Fecha del servicio; base para calcular el vencimiento.")
    numero_documento = models.CharField(max_length=40, blank=True, help_text="Cuenta de cobro o factura.")
    notas = models.TextField(blank=True)
    origen_importacion = models.CharField(max_length=120, blank=True)
    activo = models.BooleanField(default=True, help_text="False = anulado (registrado por error). No se borra.")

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
    activo = models.BooleanField(
        default=True, help_text="False = anulado: sus aplicaciones dejan de contar y los saldos vuelven."
    )
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "pago a proveedor"
        verbose_name_plural = "pagos a proveedores"
        constraints = [models.CheckConstraint(condition=models.Q(valor__gt=0), name="pago_prov_valor_positivo")]


class PagoProveedorAplicacion(ModeloBase):
    """Cuánto de un pago se aplica a cada costo, con las retenciones que ZËO le practicó al proveedor (B-4, A-08).
    Saldo del costo = valor − Σ(valor aplicado + retenciones). Las retenciones no son dinero que salió."""

    pago = models.ForeignKey(PagoProveedor, on_delete=models.CASCADE, related_name="aplicaciones")
    costo = models.ForeignKey(CostoProyecto, on_delete=models.PROTECT, related_name="aplicaciones")
    valor = models.DecimalField(**DINERO, help_text="Dinero que salió por este costo.")
    retencion_fuente = models.DecimalField(**DINERO, default=0)
    retencion_ica = models.DecimalField(**DINERO, default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["pago", "costo"], name="aplicacion_pago_costo_unica"),
            models.CheckConstraint(condition=models.Q(valor__gt=0), name="aplicacion_prov_valor_positivo"),
            models.CheckConstraint(
                condition=models.Q(retencion_fuente__gte=0, retencion_ica__gte=0),
                name="aplicacion_prov_retenciones_no_negativas",
            ),
        ]
