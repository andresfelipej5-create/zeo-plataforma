"""Modelos transversales: usuario, empresa y modelo base con auditoría."""

from django.conf import settings
from django.contrib.auth.models import AbstractUser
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
