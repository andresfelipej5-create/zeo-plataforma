"""Egresos generales de la empresa (etapa 10, D-21, A-09): todo lo que sale y no es el pago de un costo de un trabajo.

Los pagos a proveedores por un trabajo siguen en `costos` (PagoProveedor): aquí no se duplican. Gastos fijos
planeados por mes (E10-2): `GastoFijo` y `GastoFijoMes`. Los movimientos de tesorería (préstamos, aportes,
traslados, E10-3) van en tablas propias.
"""

from django.db import models
from django.db.models.functions import Lower

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class CategoriaEgreso(ModeloBase):
    """Para qué salió el dinero: impuestos, nómina, arriendo, servicios… Es una tabla para poder agregar categorías
    sin cambiar el modelo. `es_gasto_fijo` marca las que se planean cada mes (E10-2)."""

    codigo = models.CharField(max_length=20, unique=True)
    nombre = models.CharField(max_length=80)
    descripcion = models.CharField(max_length=200, blank=True, help_text="Ayuda para elegirla, en palabras sencillas.")
    es_gasto_fijo = models.BooleanField(default=False, help_text="Se planea cada mes (gastos fijos, E10-2).")
    orden = models.PositiveSmallIntegerField(default=0)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["orden", "nombre"]
        verbose_name = "categoría de egreso"
        verbose_name_plural = "categorías de egreso"

    def __str__(self):
        return self.nombre


class GastoFijo(ModeloBase):
    """Un gasto que se repite cada mes (hoja GASTOS FIJOS MES): arriendo de la oficina, internet de la sede 2…

    `valor` es lo que se espera pagar cada mes; al preparar un mes se copia a `GastoFijoMes`, donde se puede ajustar
    sin cambiar los meses anteriores. Nada se borra: se desactiva (`activo=False`) cuando se deja de pagar.
    """

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="gastos_fijos")
    categoria = models.ForeignKey(CategoriaEgreso, on_delete=models.PROTECT, related_name="gastos_fijos")
    concepto = models.CharField(max_length=120, help_text="Nombre del gasto, p. ej. «Internet sede 2».")
    valor = models.DecimalField(**DINERO, help_text="Valor que se espera pagar cada mes.")
    dia_pago = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Día del mes en que se suele pagar (1 a 31). Vacío = sin día fijo."
    )
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True, help_text="False = ya no se paga. No se borra.")
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["empresa", "categoria__orden", "concepto"]
        verbose_name = "gasto fijo"
        verbose_name_plural = "gastos fijos"
        constraints = [
            models.UniqueConstraint(Lower("concepto"), "empresa", name="gasto_fijo_concepto_unico_por_empresa"),
            models.CheckConstraint(condition=models.Q(valor__gte=0), name="gasto_fijo_valor_no_negativo"),
            models.CheckConstraint(
                condition=models.Q(dia_pago__isnull=True) | models.Q(dia_pago__gte=1, dia_pago__lte=31),
                name="gasto_fijo_dia_pago_rango",
            ),
        ]

    def __str__(self):
        return self.concepto


class GastoFijoMes(ModeloBase):
    """Lo planeado de un gasto fijo en un mes (`periodo` = primer día del mes). Lo pagado sale de los egresos
    asociados al gasto fijo con fecha en ese mes: se calcula, no se guarda."""

    gasto_fijo = models.ForeignKey(GastoFijo, on_delete=models.PROTECT, related_name="planes")
    periodo = models.DateField(help_text="Primer día del mes.")
    valor_planeado = models.DecimalField(**DINERO)
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila|columna.")

    class Meta:
        ordering = ["-periodo", "gasto_fijo__concepto"]
        verbose_name = "gasto fijo del mes"
        verbose_name_plural = "gastos fijos por mes"
        constraints = [
            models.UniqueConstraint(fields=["gasto_fijo", "periodo"], name="gasto_fijo_mes_unico"),
            models.CheckConstraint(condition=models.Q(valor_planeado__gte=0), name="gasto_fijo_mes_valor_no_negativo"),
            models.CheckConstraint(condition=models.Q(periodo__day=1), name="gasto_fijo_mes_primer_dia"),
        ]

    def __str__(self):
        return f"{self.gasto_fijo} {self.periodo:%Y-%m}"


class FacturaEgreso(ModeloBase):
    """Factura de un proveedor por algo que no es de un trabajo (arriendo, software, servicios…): lo que se le debe
    (T-56, P-89 opción B). Normalmente se carga del XML de la DIAN.

    El saldo no se guarda: es el total menos lo pagado (egresos vigentes que la pagan, con su retención). Nada se
    borra: una factura registrada por error se anula (`activo=False`) si no tiene pagos.
    """

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="facturas_egreso")
    proveedor = models.ForeignKey("terceros.Proveedor", on_delete=models.PROTECT, related_name="facturas_egreso")
    categoria = models.ForeignKey(CategoriaEgreso, on_delete=models.PROTECT, related_name="facturas")
    numero = models.CharField(max_length=40, help_text="Número de la factura del proveedor (con su prefijo).")
    cufe = models.CharField(max_length=128, blank=True, help_text="Código único de la factura electrónica.")
    fecha_emision = models.DateField()
    fecha_vencimiento = models.DateField()
    subtotal = models.DecimalField(**DINERO, help_text="Valor antes de IVA.")
    iva = models.DecimalField(**DINERO, default=0)
    total = models.DecimalField(**DINERO, help_text="Lo que se le debe al proveedor (el total de la factura).")
    concepto = models.CharField(max_length=200, help_text="Qué se compró, p. ej. «Licencia de software de octubre».")
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True, help_text="False = anulada (registrada por error). No se borra.")

    class Meta:
        ordering = ["-fecha_emision", "-id"]
        verbose_name = "factura de egreso"
        verbose_name_plural = "facturas de egreso"
        constraints = [
            models.CheckConstraint(condition=models.Q(total__gt=0), name="factura_egreso_total_positivo"),
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0, iva__gte=0), name="factura_egreso_valores_no_negativos"
            ),
            models.UniqueConstraint(fields=["cufe"], condition=~models.Q(cufe=""), name="factura_egreso_cufe_unico"),
            models.UniqueConstraint(fields=["proveedor", "numero"], name="factura_egreso_numero_unico"),
        ]
        indexes = [models.Index(fields=["empresa", "fecha_vencimiento"])]

    def __str__(self):
        return f"{self.numero} {self.proveedor}"


class Egreso(ModeloBase):
    """Dinero que salió de una empresa por algo que no es un costo de un trabajo (hoja EGRESOS MES).

    A quién se le pagó: un proveedor del catálogo (opcional) o solo el nombre (`beneficiario`), p. ej. la DIAN o el
    arrendador. Nada se borra: un egreso registrado por error se anula (`activo=False`).
    """

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="egresos")
    fecha = models.DateField()
    categoria = models.ForeignKey(CategoriaEgreso, on_delete=models.PROTECT, related_name="egresos")
    concepto = models.CharField(max_length=200, help_text="Qué se pagó, p. ej. «Arriendo oficina de marzo».")
    valor = models.DecimalField(**DINERO)
    cuenta = models.ForeignKey(
        "catalogos.CuentaBancaria",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="+",
        help_text="De dónde salió. Vacío = otro medio (efectivo, tarjeta…).",
    )
    proveedor = models.ForeignKey(
        "terceros.Proveedor", null=True, blank=True, on_delete=models.PROTECT, related_name="egresos"
    )
    beneficiario = models.CharField(max_length=150, blank=True, help_text="A quién se le pagó, si no es un proveedor.")
    gasto_fijo = models.ForeignKey(
        GastoFijo,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="egresos",
        help_text="El gasto fijo que paga (E10-2): suma a lo pagado de ese gasto en el mes de la fecha.",
    )
    factura = models.ForeignKey(
        FacturaEgreso,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="pagos",
        help_text="La factura por pagar que este egreso paga (T-56).",
    )
    retencion = models.DecimalField(
        **DINERO,
        default=0,
        help_text="Retención que ZËO le practicó al proveedor al pagar la factura: baja el saldo de la factura, pero "
        "no es dinero que salió (como B-4 en costos).",
    )
    referencia = models.CharField(max_length=80, blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True, help_text="False = anulado (registrado por error). No se borra.")
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "egreso"
        verbose_name_plural = "egresos"
        constraints = [
            models.CheckConstraint(condition=models.Q(valor__gt=0), name="egreso_valor_positivo"),
            models.CheckConstraint(condition=models.Q(retencion__gte=0), name="egreso_retencion_no_negativa"),
        ]
        indexes = [models.Index(fields=["empresa", "fecha"]), models.Index(fields=["categoria", "fecha"])]

    def __str__(self):
        return f"{self.fecha} {self.concepto} {self.valor}"
