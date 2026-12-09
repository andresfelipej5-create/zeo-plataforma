"""Clientes y proveedores."""

from django.db import models
from django.db.models.functions import Upper

from apps.core.models import ModeloBase


class TipoDocumento(models.TextChoices):
    NIT = "NIT", "NIT"
    CC = "CC", "Cédula de ciudadanía"
    CE = "CE", "Cédula de extranjería"
    PASAPORTE = "PA", "Pasaporte"


class Cliente(ModeloBase):
    """Quien contrata el trabajo (p. ej. FUSION). La marca o proyecto del cliente
    (p. ej. ARTURO CALLE) es la 'referencia' y va en la cotización/proyecto."""

    nombre = models.CharField(max_length=150)
    razon_social = models.CharField(max_length=200, blank=True)
    tipo_documento = models.CharField(max_length=3, choices=TipoDocumento.choices, blank=True)
    numero_documento = models.CharField(max_length=20, blank=True)
    digito_verificacion = models.CharField(max_length=1, blank=True)
    dias_pago = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Plazo habitual de pago. Vacío = usar el plazo por defecto."
    )
    email = models.EmailField(blank=True)
    telefono = models.CharField(max_length=30, blank=True)
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True)
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["nombre"]
        constraints = [
            models.UniqueConstraint(Upper("nombre"), name="cliente_nombre_unico_ci"),
            models.UniqueConstraint(
                fields=["tipo_documento", "numero_documento"],
                condition=~models.Q(numero_documento=""),
                name="cliente_documento_unico",
            ),
        ]

    def __str__(self):
        return self.nombre


class ContactoCliente(ModeloBase):
    """Persona de contacto del cliente (campo CONTACTO de la cotización)."""

    cliente = models.ForeignKey(Cliente, on_delete=models.CASCADE, related_name="contactos")
    nombre = models.CharField(max_length=150)
    cargo = models.CharField(max_length=100, blank=True)
    email = models.EmailField(blank=True)
    telefono = models.CharField(max_length=30, blank=True)
    activo = models.BooleanField(default=True)

    class Meta:
        ordering = ["nombre"]
        verbose_name = "contacto de cliente"
        verbose_name_plural = "contactos de clientes"

    def __str__(self):
        return f"{self.nombre} ({self.cliente})"


class Proveedor(ModeloBase):
    """Persona o empresa que presta servicios o equipos para los proyectos."""

    class CondicionPago(models.TextChoices):
        DIAS_CREDITO = "DIAS_CREDITO", "A N días de crédito"
        MENSUAL = "MENSUAL", "Pago mensual"
        CONTRA_PAGO_CLIENTE = "CONTRA_PAGO_CLIENTE", "Cuando el cliente pague el proyecto"

    nombre = models.CharField(max_length=150)
    tipo_documento = models.CharField(max_length=3, choices=TipoDocumento.choices, blank=True)
    numero_documento = models.CharField(max_length=20, blank=True)
    digito_verificacion = models.CharField(max_length=1, blank=True)
    condicion_pago = models.CharField(max_length=20, choices=CondicionPago.choices, blank=True)
    dias_credito = models.PositiveSmallIntegerField(
        null=True, blank=True, help_text="Se llena a mano por ahora (acordado en la reunión)."
    )
    categorias = models.ManyToManyField(
        "catalogos.CategoriaConcepto",
        blank=True,
        related_name="proveedores",
        help_text="Conceptos que suele prestar (asistencia, transporte...).",
    )
    notas = models.TextField(blank=True)
    activo = models.BooleanField(default=True)
    origen_importacion = models.CharField(max_length=120, blank=True, help_text="archivo|hoja|fila (A-01, B-1).")

    class Meta:
        ordering = ["nombre"]
        verbose_name_plural = "proveedores"
        constraints = [
            models.UniqueConstraint(Upper("nombre"), name="proveedor_nombre_unico_ci"),
            models.UniqueConstraint(
                fields=["tipo_documento", "numero_documento"],
                condition=~models.Q(numero_documento=""),
                name="proveedor_documento_unico",
            ),
        ]

    def __str__(self):
        return self.nombre


class ProveedorDatosSensibles(ModeloBase):
    """Datos personales y bancarios del proveedor (formulario de Proveedores.xlsx).

    Tabla separada a propósito: solo los roles con el permiso
    `terceros.view_proveedordatossensibles` pueden verla (ver docs/SECURITY.md).
    Si se cifran en reposo está pendiente de decidir (DECISIONS.md)."""

    proveedor = models.OneToOneField(Proveedor, on_delete=models.CASCADE, related_name="datos_sensibles")
    email = models.EmailField(blank=True)
    telefono = models.CharField(max_length=30, blank=True)
    direccion = models.CharField(max_length=200, blank=True)
    fecha_nacimiento = models.DateField(null=True, blank=True)
    banco = models.CharField(max_length=80, blank=True)
    tipo_cuenta = models.CharField(max_length=30, blank=True)
    numero_cuenta = models.CharField(max_length=40, blank=True)
    arl = models.CharField(max_length=80, blank=True)
    eps = models.CharField(max_length=80, blank=True)
    archivo_rut = models.FileField(upload_to="proveedores/rut/", blank=True)
    archivo_documento = models.FileField(upload_to="proveedores/documento/", blank=True)

    class Meta:
        verbose_name = "datos sensibles de proveedor"
        verbose_name_plural = "datos sensibles de proveedores"

    def __str__(self):
        return f"Datos de {self.proveedor}"
