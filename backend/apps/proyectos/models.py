"""Proyectos (los 'trabajos' de la hoja 2026 GENERAL) y su programación."""

from django.db import models

from apps.core.models import ModeloBase

DINERO = {"max_digits": 14, "decimal_places": 2}


class Proyecto(ModeloBase):
    """Trabajo aprobado que se va a hacer o ya se hizo. Nace de una cotización
    aprobada, o se crea directo (p. ej. trabajos importados del Excel)."""

    class Estado(models.TextChoices):
        PROGRAMADO = "PROGRAMADO", "Programado"
        EN_CURSO = "EN_CURSO", "En curso"
        REALIZADO = "REALIZADO", "Realizado"
        CANCELADO = "CANCELADO", "Cancelado"

    empresa = models.ForeignKey("core.Empresa", on_delete=models.PROTECT, related_name="proyectos")
    cliente = models.ForeignKey("terceros.Cliente", on_delete=models.PROTECT, related_name="proyectos")
    cotizacion = models.OneToOneField(
        "cotizaciones.Cotizacion", null=True, blank=True, on_delete=models.PROTECT, related_name="proyecto"
    )
    referencia = models.CharField(max_length=150, blank=True)
    descripcion = models.CharField(max_length=250, blank=True)
    estado = models.CharField(max_length=10, choices=Estado.choices, default=Estado.PROGRAMADO)
    fecha_inicio = models.DateField(null=True, blank=True)
    fecha_fin = models.DateField(null=True, blank=True)
    anio = models.PositiveSmallIntegerField(help_text="Año del trabajo (para filtros y para datos sin día).")
    mes = models.PositiveSmallIntegerField()
    valor_neto = models.DecimalField(**DINERO, default=0, help_text="Valor antes de IVA (VT NETO).")
    dias_texto_origen = models.CharField(max_length=60, blank=True, help_text="Texto original del Excel.")
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila")
    notas = models.TextField(blank=True)

    class Meta:
        ordering = ["-anio", "-mes", "-fecha_inicio", "-id"]
        constraints = [
            models.CheckConstraint(condition=models.Q(mes__gte=1, mes__lte=12), name="proyecto_mes_valido"),
            models.CheckConstraint(condition=models.Q(valor_neto__gte=0), name="proyecto_valor_no_negativo"),
            models.CheckConstraint(
                condition=models.Q(fecha_fin__isnull=True)
                | models.Q(fecha_inicio__isnull=True)
                | models.Q(fecha_fin__gte=models.F("fecha_inicio")),
                name="proyecto_fechas_ordenadas",
            ),
        ]
        indexes = [
            models.Index(fields=["empresa", "anio", "mes"]),
            models.Index(fields=["cliente", "anio", "mes"]),
            models.Index(fields=["estado"]),
        ]

    def __str__(self):
        ref = f"/{self.referencia}" if self.referencia else ""
        return f"{self.cliente}{ref} {self.anio}-{self.mes:02d}"


class ProyectoDesglose(ModeloBase):
    """Cuánto del valor del proyecto corresponde a cada concepto
    (columnas TRANSP, ASIST, EQPO, POST PRO, FOTOS, VIDEO del Excel)."""

    proyecto = models.ForeignKey(Proyecto, on_delete=models.CASCADE, related_name="desglose")
    categoria = models.ForeignKey("catalogos.CategoriaConcepto", on_delete=models.PROTECT, related_name="+")
    valor = models.DecimalField(**DINERO)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["proyecto", "categoria"], name="desglose_categoria_unica"),
            models.CheckConstraint(condition=models.Q(valor__gte=0), name="desglose_valor_no_negativo"),
        ]


class Programacion(ModeloBase):
    """Día agendado de un proyecto (reemplaza el registro en Google Calendar)."""

    proyecto = models.ForeignKey(Proyecto, on_delete=models.CASCADE, related_name="programacion")
    fecha = models.DateField()
    hora_inicio = models.TimeField(null=True, blank=True)
    hora_fin = models.TimeField(null=True, blank=True)
    descripcion = models.CharField(max_length=200, blank=True, help_text="Asistencia, equipo, transporte...")
    lugar = models.CharField(max_length=150, blank=True, default="", help_text="Dónde es: estudio, dirección, ciudad.")
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True, help_text="False = se quitó del calendario (no se borra).")

    class Meta:
        ordering = ["fecha", "hora_inicio"]
        verbose_name = "programación"
        verbose_name_plural = "programación"
        indexes = [models.Index(fields=["fecha"])]
