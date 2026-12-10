"""Serializadores de clientes, contactos y proveedores.

Los datos sensibles de proveedores (ProveedorDatosSensibles) NUNCA se exponen aquí: tendrán endpoint propio con
permiso explícito (E11-2, P-22). Ver docs/SECURITY.md §2.7.
"""

from rest_framework import serializers

from apps.catalogos.models import CategoriaConcepto

from . import services
from .models import Cliente, ContactoCliente, Proveedor


class _TerceroMixin:
    """Validaciones comunes a clientes y proveedores: nombre único (sin importar mayúsculas) y documento."""

    nombre_entidad = "registro"

    def validate_nombre(self, valor):
        valor = services.normalizar_nombre(valor)
        if not valor:
            raise serializers.ValidationError("Escriba el nombre.")
        modelo = self.Meta.model
        repetido = modelo.objects.filter(nombre__iexact=valor)
        if self.instance is not None:
            repetido = repetido.exclude(pk=self.instance.pk)
        if repetido.exists():
            raise serializers.ValidationError(f"Ya existe un {self.nombre_entidad} con el nombre «{valor}».")
        return valor

    def validate(self, datos):
        datos = super().validate(datos)
        actual = self.instance

        def valor(campo):
            if campo in datos:
                return datos[campo]
            return getattr(actual, campo, "") if actual is not None else ""

        tipo = valor("tipo_documento")
        try:
            numero, dv = services.validar_documento(tipo, valor("numero_documento"), valor("digito_verificacion"))
        except services.DocumentoInvalido as error:
            raise serializers.ValidationError({error.campo: [error.mensaje]}) from error
        datos["numero_documento"], datos["digito_verificacion"] = numero, dv

        if numero:
            repetido = self.Meta.model.objects.filter(tipo_documento=tipo, numero_documento=numero)
            if actual is not None:
                repetido = repetido.exclude(pk=actual.pk)
            existente = repetido.first()
            if existente is not None:
                raise serializers.ValidationError(
                    {"numero_documento": [f"Ese documento ya está registrado para «{existente.nombre}»."]}
                )
        return datos


class ContactoClienteSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactoCliente
        fields = ["id", "cliente", "nombre", "cargo", "email", "telefono", "activo"]

    def validate_nombre(self, valor):
        valor = services.normalizar_nombre(valor)
        if not valor:
            raise serializers.ValidationError("Escriba el nombre del contacto.")
        return valor

    def validate_cliente(self, cliente):
        if self.instance is not None and cliente != self.instance.cliente:
            raise serializers.ValidationError("No se puede pasar un contacto a otro cliente.")
        return cliente


class ClienteSerializer(_TerceroMixin, serializers.ModelSerializer):
    nombre_entidad = "cliente"

    class Meta:
        model = Cliente
        fields = [
            "id",
            "nombre",
            "razon_social",
            "tipo_documento",
            "numero_documento",
            "digito_verificacion",
            "dias_pago",
            "email",
            "telefono",
            "notas",
            "activo",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = ["creado_en", "actualizado_en"]
        # La unicidad sin importar mayúsculas se valida arriba con un mensaje claro.
        validators = []


class ClienteDetalleSerializer(ClienteSerializer):
    contactos = ContactoClienteSerializer(many=True, read_only=True)

    class Meta(ClienteSerializer.Meta):
        fields = [*ClienteSerializer.Meta.fields, "contactos"]


class ProveedorSerializer(_TerceroMixin, serializers.ModelSerializer):
    nombre_entidad = "proveedor"
    categorias = serializers.PrimaryKeyRelatedField(
        many=True, required=False, queryset=CategoriaConcepto.objects.filter(activo=True)
    )
    categorias_nombres = serializers.SerializerMethodField()

    class Meta:
        model = Proveedor
        fields = [
            "id",
            "nombre",
            "tipo_documento",
            "numero_documento",
            "digito_verificacion",
            "condicion_pago",
            "dias_credito",
            "categorias",
            "categorias_nombres",
            "notas",
            "activo",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = ["creado_en", "actualizado_en"]
        validators = []

    def get_categorias_nombres(self, obj):
        return [c.nombre for c in obj.categorias.all()]

    def validate(self, datos):
        datos = super().validate(datos)
        condicion = datos.get("condicion_pago", getattr(self.instance, "condicion_pago", ""))
        dias = datos.get("dias_credito", getattr(self.instance, "dias_credito", None))
        if condicion == Proveedor.CondicionPago.DIAS_CREDITO and dias is None:
            raise serializers.ValidationError({"dias_credito": ["Indique cuántos días de crédito da este proveedor."]})
        return datos
