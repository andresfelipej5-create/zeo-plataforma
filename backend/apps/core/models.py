"""Modelos transversales: usuario, empresa y modelo base con auditoría."""

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models


class Usuario(AbstractUser):
    """Usuario de la plataforma. Los roles se manejan con Grupos de Django
    (Administrador, Operación, Contabilidad). Ver docs/SECURITY.md."""

    class Meta:
        verbose_name = "usuario"
        verbose_name_plural = "usuarios"


class ModeloBase(models.Model):
    """Campos de auditoría comunes. Todos los modelos de negocio heredan de aquí."""

    creado_en = models.DateTimeField(auto_now_add=True)
    actualizado_en = models.DateTimeField(auto_now=True)
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    actualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        abstract = True


class Empresa(ModeloBase):
    """Quién factura: ZËO SAS (persona jurídica) o JB (persona natural).

    Todo registro de negocio pertenece a una empresa; así se implementa el
    filtro ZËO/JB que pidió Johan en la reunión del 3-dic-2026.
    """

    class TipoPersona(models.TextChoices):
        JURIDICA = "JURIDICA", "Persona jurídica"
        NATURAL = "NATURAL", "Persona natural"

    codigo = models.CharField(max_length=10, unique=True)
    nombre = models.CharField(max_length=150)
    tipo_persona = models.CharField(max_length=10, choices=TipoPersona.choices)
    numero_documento = models.CharField(max_length=20, blank=True)
    digito_verificacion = models.CharField(max_length=1, blank=True)
    responsable_iva = models.BooleanField(help_text="Si es False, sus documentos de cobro no llevan IVA (caso JB).")
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["codigo"]

    def __str__(self):
        return self.codigo


class MarcaRevision(ModeloBase):
    """Un registro de cualquier módulo marcado "por revisar", con el motivo (D-16, B-8).

    Una tabla para todos los modelos (en lugar de dos columnas en cada uno) para que costos, recaudos y reportes
    separen lo "por revisar" sin depender de la app de migración. Un registro puede tener varias marcas, una por
    motivo; una marca no se borra: se resuelve (quién, cuándo y cómo). Reglas en `apps/core/revision.py`.
    """

    content_type = models.ForeignKey(ContentType, on_delete=models.PROTECT, related_name="+")
    object_id = models.PositiveBigIntegerField()
    objeto = GenericForeignKey("content_type", "object_id")
    motivo = models.CharField(max_length=60, help_text="Código del motivo, p. ej. pagado_segun_excel_sin_egreso.")
    detalle = models.TextField(blank=True, help_text="Qué se encontró, en palabras para la persona que revisa.")
    origen = models.CharField(max_length=120, blank=True, help_text="Quién la puso: archivo|hoja|fila o lote.")
    resuelta = models.BooleanField(default=False)
    resuelta_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    resuelta_en = models.DateTimeField(null=True, blank=True)
    resolucion = models.TextField(blank=True, help_text="Qué se decidió al revisarla.")

    class Meta:
        ordering = ["-creado_en", "-id"]
        verbose_name = "marca de revisión"
        verbose_name_plural = "marcas de revisión"
        constraints = [
            models.UniqueConstraint(
                fields=["content_type", "object_id", "motivo"],
                condition=models.Q(resuelta=False),
                name="marca_pendiente_unica",
            ),
            models.CheckConstraint(
                condition=models.Q(resuelta=False, resuelta_en__isnull=True)
                | models.Q(resuelta=True, resuelta_en__isnull=False),
                name="marca_resuelta_con_fecha",
            ),
        ]
        indexes = [models.Index(fields=["content_type", "object_id"]), models.Index(fields=["motivo", "resuelta"])]

    def __str__(self):
        return f"{self.motivo} ({self.content_type.model} {self.object_id})"
