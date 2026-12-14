"""Control tributario (T-67): perfil del contribuyente, reglas con vigencia, calendario, obligaciones y reservas.

Este módulo **no copia** los datos de otros módulos: el IVA de las ventas sale de las facturas (`facturacion`), lo
recibido y las retenciones que le practican a la empresa de los recaudos (`recaudos`), el IVA de las compras de las
facturas de proveedores (`egresos`) y las retenciones que la empresa practica de los pagos a proveedores (`costos`) y de
los egresos. Aquí solo se guarda lo que no existía: cómo es tributariamente cada empresa, las reglas y fechas oficiales,
las obligaciones con su estado, el dinero apartado y las revisiones que hace una persona (IVA de compras, retenciones).

Cada empresa (ZËO, JB) es un contribuyente distinto: nada de este módulo mezcla las dos.
Saldos calculados, no guardados (CLAUDE.md §4.5): lo pagado de una obligación y el saldo de una reserva se suman.
"""

from django.conf import settings
from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class Impuesto(models.TextChoices):
    IVA = "IVA", "IVA"
    RETEFUENTE = "RETEFUENTE", "Retención en la fuente"
    RETEIVA = "RETEIVA", "Retención de IVA"
    RENTA = "RENTA", "Impuesto de renta"
    AUTORRETENCION = "AUTORRETENCION", "Autorretención de renta"
    ICA = "ICA", "Industria y comercio (ICA)"
    RETEICA = "RETEICA", "Retención de ICA"
    INC = "INC", "Impuesto nacional al consumo"
    RST = "RST", "Régimen simple"
    GENERAL = "GENERAL", "General (UVT y umbrales)"


class Periodicidad(models.TextChoices):
    MENSUAL = "MENSUAL", "Mensual"
    BIMESTRAL = "BIMESTRAL", "Bimestral"
    CUATRIMESTRAL = "CUATRIMESTRAL", "Cuatrimestral"
    ANUAL = "ANUAL", "Anual"


class EstadoRegla(models.TextChoices):
    VERIFICADA = "VERIFICADA", "Verificada en la fuente oficial"
    POR_VALIDAR = "POR_VALIDAR", "Por validar con el contador"
    DEROGADA = "DEROGADA", "Ya no aplica"


class PerfilTributario(ModeloBase):
    """Cómo es tributariamente una empresa (lo que dice su RUT). Lo demás se reutiliza de `core.Empresa`: nombre,
    persona natural o jurídica, NIT, dígito de verificación y si es responsable de IVA (eso lo usa la facturación).

    Ningún impuesto se activa solo: `services.obligaciones_aplicables` decide con estos datos y dice qué falta.
    `campos_por_validar`: los datos que el contador todavía debe confirmar (los cálculos que dependen de ellos salen
    «por validar»).
    """

    class Regimen(models.TextChoices):
        ORDINARIO = "ORDINARIO", "Régimen ordinario"
        SIMPLE = "SIMPLE", "Régimen simple de tributación"

    class PeriodicidadIca(models.TextChoices):
        BIMESTRAL = "BIMESTRAL", "Bimestral"
        ANUAL = "ANUAL", "Anual"

    empresa = models.OneToOneField("core.Empresa", on_delete=models.PROTECT, related_name="perfil_tributario")
    regimen = models.CharField(max_length=10, choices=Regimen.choices, default=Regimen.ORDINARIO)
    gran_contribuyente = models.BooleanField(default=False)
    periodicidad_iva = models.CharField(
        max_length=13,
        choices=[(Periodicidad.BIMESTRAL, "Bimestral"), (Periodicidad.CUATRIMESTRAL, "Cuatrimestral")],
        blank=True,
        help_text="Art. 600 E.T.: bimestral con ingresos del año anterior ≥ 92.000 UVT; si no, cuatrimestral.",
    )
    agente_retenedor = models.BooleanField(
        default=False, help_text="RUT responsabilidad 07: declara el formulario 350."
    )
    autorretenedor = models.BooleanField(default=False, help_text="Autorretención especial de renta (art. 114-1 E.T.).")
    responsable_ica = models.BooleanField(default=False)
    municipio_ica = models.CharField(max_length=80, blank=True, help_text="Municipio donde declara ICA.")
    actividad_economica = models.CharField(max_length=6, blank=True, help_text="Código CIIU principal del RUT.")
    periodicidad_ica = models.CharField(max_length=9, choices=PeriodicidadIca.choices, blank=True)
    agente_reteica = models.BooleanField(default=False, help_text="Agente de retención de ICA en su municipio.")
    responsable_inc = models.BooleanField(default=False, help_text="Impuesto al consumo (restaurantes, bares…).")
    responsabilidades_rut = models.JSONField(
        default=list, blank=True, help_text='Códigos de la casilla 53 del RUT, p. ej. ["05", "07", "48"].'
    )
    fecha_rut = models.DateField(null=True, blank=True, help_text="Fecha del RUT del que se tomaron los datos.")
    campos_por_validar = models.JSONField(default=list, blank=True)
    notas = models.TextField(blank=True)

    class Meta:
        verbose_name = "perfil tributario"
        verbose_name_plural = "perfiles tributarios"

    def __str__(self):
        return f"Perfil tributario {self.empresa}"


class AccesoTributario(ModeloBase):
    """Qué empresas puede ver un usuario en el control tributario. El Administrador ve todas; cualquier otro usuario
    solo las que tenga aquí (además del permiso del módulo). Sin filas = no ve ninguna (seguro por defecto)."""

    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="accesos_tributarios")
    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="+")

    class Meta:
        verbose_name = "acceso al control tributario"
        verbose_name_plural = "accesos al control tributario"
        constraints = [models.UniqueConstraint(fields=["usuario", "empresa"], name="acceso_tributario_unico")]

    def __str__(self):
        return f"{self.usuario} → {self.empresa}"


class ReglaTributaria(ModeloBase):
    """Motor de reglas (una fila = una regla con vigencia y fuente). Los cálculos del módulo nunca escriben tarifas:
    las piden a `reglas.py`. El IVA general y las retenciones que ya usa la plataforma siguen en
    `catalogos.ParametroTributario` (una sola fuente): `reglas.py` los lee de allá.

    Una regla cambia agregando otra versión o una vigencia nueva, nunca editando la anterior (así un periodo viejo se
    calcula con la regla de su época). `estado=POR_VALIDAR` hace que todo cálculo que la use salga «por validar».
    """

    class Unidad(models.TextChoices):
        PORCENTAJE = "PORCENTAJE", "Porcentaje (0.19 = 19 %)"
        PESOS = "PESOS", "Pesos"
        UVT = "UVT", "UVT"

    codigo = models.CharField(max_length=40, help_text="Identificador estable, p. ej. UVT, RETEIVA_GENERAL.")
    nombre = models.CharField(max_length=150)
    impuesto = models.CharField(max_length=14, choices=Impuesto.choices)
    concepto = models.CharField(max_length=40, blank=True, help_text="Concepto o actividad (CIIU) a la que aplica.")
    jurisdiccion = models.CharField(max_length=40, blank=True, help_text="Municipio; vacío = nacional.")
    tipo_contribuyente = models.CharField(max_length=10, blank=True, help_text="JURIDICA, NATURAL o vacío (todos).")
    unidad = models.CharField(max_length=10, choices=Unidad.choices)
    valor = models.DecimalField(max_digits=16, decimal_places=6, help_text="Tarifa (fracción), pesos o UVT.")
    base_minima_uvt = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    condiciones = models.JSONField(default=dict, blank=True)
    vigente_desde = models.DateField()
    vigente_hasta = models.DateField(null=True, blank=True)
    fuente_normativa = models.CharField(max_length=300)
    url_fuente = models.URLField(max_length=300, blank=True)
    estado = models.CharField(max_length=11, choices=EstadoRegla.choices, default=EstadoRegla.POR_VALIDAR)
    version = models.PositiveSmallIntegerField(default=1)
    fecha_revision = models.DateField(help_text="Cuándo se revisó la fuente por última vez.")
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["impuesto", "codigo", "-vigente_desde", "-version"]
        verbose_name = "regla tributaria"
        verbose_name_plural = "reglas tributarias"
        constraints = [
            models.UniqueConstraint(
                fields=["codigo", "concepto", "jurisdiccion", "tipo_contribuyente", "vigente_desde", "version"],
                name="regla_tributaria_unica",
            ),
            models.CheckConstraint(condition=models.Q(valor__gte=0), name="regla_valor_no_negativo"),
            models.CheckConstraint(
                condition=models.Q(vigente_hasta__isnull=True) | models.Q(vigente_hasta__gte=models.F("vigente_desde")),
                name="regla_vigencia_ordenada",
            ),
        ]

    def __str__(self):
        return f"{self.codigo} v{self.version} desde {self.vigente_desde}"


class VencimientoOficial(ModeloBase):
    """Una fecha del calendario oficial (DIAN o municipio): impuesto, periodo, dígitos del NIT y fecha límite.

    `digitos`: último dígito ("1"…"0") o los dos últimos ("01-02") para renta de personas naturales; vacío = todos.
    """

    impuesto = models.CharField(max_length=14, choices=Impuesto.choices)
    periodicidad = models.CharField(max_length=13, choices=Periodicidad.choices)
    tipo_contribuyente = models.CharField(max_length=10, blank=True, help_text="JURIDICA, NATURAL, GRAN o vacío.")
    jurisdiccion = models.CharField(max_length=40, blank=True, help_text="Vacío = nacional (DIAN).")
    periodo_inicio = models.DateField()
    periodo_fin = models.DateField()
    cuota = models.PositiveSmallIntegerField(default=1, help_text="Renta: 1 = declaración o primera cuota.")
    descripcion_cuota = models.CharField(max_length=60, blank=True)
    digitos = models.CharField(max_length=5, blank=True)
    fecha_limite = models.DateField()
    fuente = models.CharField(max_length=300)
    url_fuente = models.URLField(max_length=300, blank=True)
    estado = models.CharField(max_length=11, choices=EstadoRegla.choices, default=EstadoRegla.POR_VALIDAR)

    class Meta:
        ordering = ["fecha_limite", "impuesto"]
        verbose_name = "vencimiento oficial"
        verbose_name_plural = "vencimientos oficiales"
        constraints = [
            models.UniqueConstraint(
                fields=[
                    "impuesto",
                    "periodicidad",
                    "tipo_contribuyente",
                    "jurisdiccion",
                    "periodo_inicio",
                    "cuota",
                    "digitos",
                ],
                name="vencimiento_oficial_unico",
            ),  # fmt: skip
            models.CheckConstraint(
                condition=models.Q(periodo_fin__gte=models.F("periodo_inicio")), name="vencimiento_periodo_ordenado"
            ),
        ]

    def __str__(self):
        return f"{self.impuesto} {self.periodo_inicio:%Y-%m} dígitos {self.digitos or 'todos'}: {self.fecha_limite}"


class ObligacionTributaria(ModeloBase):
    """Una declaración o pago que la empresa debe hacer (IVA de marzo-abril, retención de octubre…).

    Se crea sola desde el calendario oficial según el perfil (`obligaciones.generar`) o a mano cuando no hay
    información para calcularla. Próxima a vencer y vencida se calculan con la fecha; lo pagado se suma de
    `PagoObligacion` (no se guarda). Al marcarla declarada se guarda una foto del cálculo (`calculo_al_declarar`): es el
    historial de cálculos.
    """

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        DECLARADA = "DECLARADA", "Declarada"
        POR_VERIFICAR = "POR_VERIFICAR", "Pendiente de verificación"

    class Origen(models.TextChoices):
        CALENDARIO = "CALENDARIO", "Calendario oficial"
        MANUAL = "MANUAL", "Registrada a mano"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="obligaciones_tributarias")
    impuesto = models.CharField(max_length=14, choices=Impuesto.choices)
    periodicidad = models.CharField(max_length=13, choices=Periodicidad.choices)
    periodo_inicio = models.DateField()
    periodo_fin = models.DateField()
    cuota = models.PositiveSmallIntegerField(default=1)
    nombre = models.CharField(max_length=120)
    fecha_vencimiento = models.DateField(null=True, blank=True, help_text="Vacío = sin fecha conocida.")
    origen = models.CharField(max_length=10, choices=Origen.choices, default=Origen.CALENDARIO)
    vencimiento_oficial = models.ForeignKey(
        VencimientoOficial, null=True, blank=True, on_delete=models.PROTECT, related_name="obligaciones"
    )
    estado = models.CharField(max_length=13, choices=Estado.choices, default=Estado.PENDIENTE)
    valor_declarado = models.DecimalField(**DINERO, null=True, blank=True)
    fecha_presentacion = models.DateField(null=True, blank=True)
    numero_formulario = models.CharField(max_length=40, blank=True)
    ajuste = models.DecimalField(
        **DINERO,
        default=0,
        help_text="Ajustes que la plataforma no conoce (saldo a favor anterior, sanciones…). Suma o resta.",
    )
    nota_ajuste = models.CharField(max_length=200, blank=True)
    calculo_al_declarar = models.JSONField(null=True, blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True, help_text="False = anulada (registrada por error). No se borra.")

    class Meta:
        ordering = ["fecha_vencimiento", "impuesto", "periodo_inicio"]
        verbose_name = "obligación tributaria"
        verbose_name_plural = "obligaciones tributarias"
        constraints = [
            models.UniqueConstraint(
                fields=["empresa", "impuesto", "periodo_inicio", "periodo_fin", "cuota"],
                condition=models.Q(activo=True),
                name="obligacion_unica_por_periodo",
            ),
            models.CheckConstraint(
                condition=models.Q(periodo_fin__gte=models.F("periodo_inicio")), name="obligacion_periodo_ordenado"
            ),
            models.CheckConstraint(
                condition=models.Q(valor_declarado__isnull=True) | models.Q(valor_declarado__gte=0),
                name="obligacion_declarado_no_negativo",
            ),
        ]
        indexes = [models.Index(fields=["empresa", "fecha_vencimiento"])]

    def __str__(self):
        return self.nombre


class ReservaTributaria(ModeloBase):
    """Un «sobre» de dinero apartado para impuestos (IVA, retenciones, renta, ICA u otro).

    `cuenta`: dónde dice la persona que está el dinero. La plataforma no está conectada al banco: lo apartado es lo que
    se registró; solo los movimientos con referencia de transferencia tienen soporte bancario.
    """

    class Tipo(models.TextChoices):
        IVA = "IVA", "Reserva de IVA"
        RETENCIONES = "RETENCIONES", "Reserva de retenciones"
        RENTA = "RENTA", "Reserva de renta"
        ICA = "ICA", "Reserva de ICA"
        OTRA = "OTRA", "Otra reserva tributaria"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="reservas_tributarias")
    tipo = models.CharField(max_length=11, choices=Tipo.choices)
    nombre = models.CharField(max_length=80)
    cuenta = models.ForeignKey(
        "catalogos.CuentaBancaria", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["empresa", "tipo", "nombre"]
        verbose_name = "reserva tributaria"
        verbose_name_plural = "reservas tributarias"
        constraints = [
            # Una sola reserva activa por impuesto: así lo recomendado y lo apartado nunca se suman dos veces.
            models.UniqueConstraint(
                fields=["empresa", "tipo"],
                condition=models.Q(activo=True) & ~models.Q(tipo="OTRA"),
                name="reserva_unica_por_impuesto",
            ),
        ]

    def __str__(self):
        return f"{self.nombre} ({self.empresa})"


class MovimientoReserva(ModeloBase):
    """Entrada o salida de una reserva. Entradas: APARTADO (anotado, sin soporte bancario) y TRANSFERENCIA (con
    referencia). Salidas: RETIRO y PAGO_IMPUESTO. Nada se borra: un movimiento errado se anula con su motivo."""

    class Tipo(models.TextChoices):
        APARTADO = "APARTADO", "Apartado (anotado, sin movimiento bancario)"
        TRANSFERENCIA = "TRANSFERENCIA", "Transferencia a la cuenta de la reserva"
        RETIRO = "RETIRO", "Retiro"
        PAGO_IMPUESTO = "PAGO_IMPUESTO", "Pago de un impuesto"

    ENTRADAS = (Tipo.APARTADO, Tipo.TRANSFERENCIA)

    reserva = models.ForeignKey(ReservaTributaria, on_delete=models.PROTECT, related_name="movimientos")
    fecha = models.DateField()
    tipo = models.CharField(max_length=13, choices=Tipo.choices)
    valor = models.DecimalField(**DINERO)
    descripcion = models.CharField(max_length=200)
    referencia = models.CharField(max_length=80, blank=True)
    activo = models.BooleanField(default=True)
    motivo_anulacion = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "movimiento de reserva"
        verbose_name_plural = "movimientos de reserva"
        constraints = [
            models.CheckConstraint(condition=models.Q(valor__gt=0), name="movimiento_reserva_valor_positivo"),
            models.CheckConstraint(
                condition=~models.Q(tipo="TRANSFERENCIA") | ~models.Q(referencia=""),
                name="transferencia_con_referencia",
            ),
        ]

    def __str__(self):
        return f"{self.get_tipo_display()} {self.valor} ({self.fecha})"


class PagoObligacion(ModeloBase):
    """Un pago de una obligación (puede haber varios: cuotas). Puede salir de una reserva (crea su movimiento) y
    enlazarse con el egreso de la categoría «Impuestos» que ya se registró en Egresos, para no registrarlo dos veces."""

    obligacion = models.ForeignKey(ObligacionTributaria, on_delete=models.PROTECT, related_name="pagos")
    fecha = models.DateField()
    valor = models.DecimalField(**DINERO)
    referencia = models.CharField(max_length=80, blank=True)
    egreso = models.OneToOneField(
        "egresos.Egreso", null=True, blank=True, on_delete=models.PROTECT, related_name="pago_tributario"
    )
    movimiento_reserva = models.OneToOneField(
        MovimientoReserva, null=True, blank=True, on_delete=models.PROTECT, related_name="pago_obligacion"
    )
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["-fecha", "-id"]
        verbose_name = "pago de obligación"
        verbose_name_plural = "pagos de obligaciones"
        constraints = [models.CheckConstraint(condition=models.Q(valor__gt=0), name="pago_obligacion_positivo")]


class RevisionIvaCompra(ModeloBase):
    """Si el IVA de una factura de compra (Egresos) se puede descontar. Sin revisión, la plataforma la clasifica sola
    (`calculos.estado_iva_compra`): potencialmente descontable si es electrónica (tiene CUFE) y tiene IVA; si no,
    pendiente. Solo lo VALIDADO resta en el IVA estimado por pagar."""

    class Estado(models.TextChoices):
        POTENCIAL = "POTENCIAL", "Potencialmente descontable"
        NO_DESCONTABLE = "NO_DESCONTABLE", "No descontable"
        PENDIENTE = "PENDIENTE", "Pendiente de revisión"
        VALIDADO = "VALIDADO", "Validado"
        RECHAZADO = "RECHAZADO", "Rechazado"

    factura = models.OneToOneField("egresos.FacturaEgreso", on_delete=models.PROTECT, related_name="revision_iva")
    estado = models.CharField(max_length=14, choices=Estado.choices)
    periodo_descuento = models.DateField(
        null=True,
        blank=True,
        help_text="Primer día del periodo en que se descuenta (art. 496 E.T. permite periodos siguientes). "
        "Vacío = el de la factura.",
    )
    motivo = models.CharField(max_length=300, blank=True)

    class Meta:
        verbose_name = "revisión de IVA de compra"
        verbose_name_plural = "revisiones de IVA de compras"


class VerificacionRetencion(ModeloBase):
    """Verificación de las retenciones que un cliente le practicó a la empresa al pagarle (una aplicación de un
    recaudo). `retencion_iva`: la parte de «otras deducciones» que fue retención de IVA (antes no se separaba)."""

    class Estado(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Sin verificar"
        CERTIFICADO = "CERTIFICADO", "Certificado recibido"
        VERIFICADA = "VERIFICADA", "Verificada"
        RECHAZADA = "RECHAZADA", "No corresponde"

    aplicacion = models.OneToOneField(
        "recaudos.RecaudoAplicacion", on_delete=models.PROTECT, related_name="verificacion_retencion"
    )
    estado = models.CharField(max_length=11, choices=Estado.choices, default=Estado.PENDIENTE)
    retencion_iva = models.DecimalField(**DINERO, default=0)
    soporte = models.CharField(max_length=200, blank=True, help_text="Certificado o comprobante.")
    notas = models.CharField(max_length=300, blank=True)

    class Meta:
        verbose_name = "verificación de retención"
        verbose_name_plural = "verificaciones de retenciones"
        constraints = [
            models.CheckConstraint(condition=models.Q(retencion_iva__gte=0), name="verificacion_reteiva_no_negativa")
        ]


class AsignacionIvaRecaudo(ModeloBase):
    """Cómo se reparte el IVA en un pago parcial (D-28). Sin fila = proporcional."""

    class Modo(models.TextChoices):
        PROPORCIONAL = "PROPORCIONAL", "Proporcional al pago"
        IVA_PRIMERO = "IVA_PRIMERO", "Todo el IVA con este pago"
        IVA_AL_FINAL = "IVA_AL_FINAL", "El IVA llega al final"

    aplicacion = models.OneToOneField(
        "recaudos.RecaudoAplicacion", on_delete=models.PROTECT, related_name="asignacion_iva"
    )
    modo = models.CharField(max_length=12, choices=Modo.choices)

    class Meta:
        verbose_name = "reparto del IVA en un pago"
        verbose_name_plural = "repartos del IVA en pagos"


class AlertaRevisada(ModeloBase):
    """Una alerta que la persona marcó como revisada. La clave identifica la alerta (tipo, empresa, periodo y valor):
    si la cifra cambia, la alerta vuelve a aparecer; la misma alerta nunca se repite."""

    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="+")
    clave = models.CharField(max_length=160)

    class Meta:
        verbose_name = "alerta revisada"
        verbose_name_plural = "alertas revisadas"
        constraints = [models.UniqueConstraint(fields=["usuario", "clave"], name="alerta_revisada_unica")]
