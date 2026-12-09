"""Serializadores de facturación. Validan la entrada; las reglas están en services.py."""

from decimal import Decimal

from rest_framework import serializers

from apps.proyectos.models import Proyecto

from .models import DocumentoCobro, DocumentoCobroProyecto

DINERO = {"max_digits": 14, "decimal_places": 2}


class RepartoSerializer(serializers.ModelSerializer):
    """Parte del documento que es de cada trabajo (D-26)."""

    proyecto_referencia = serializers.CharField(source="proyecto.referencia", read_only=True)
    proyecto_descripcion = serializers.CharField(source="proyecto.descripcion", read_only=True)

    class Meta:
        model = DocumentoCobroProyecto
        fields = ["proyecto", "proyecto_referencia", "proyecto_descripcion", "valor"]
        read_only_fields = fields


class DocumentoSerializer(serializers.ModelSerializer):
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    tipo_nombre = serializers.CharField(source="get_tipo_display", read_only=True)
    estado_nombre = serializers.CharField(source="get_estado_display", read_only=True)
    cliente = serializers.IntegerField(source="proyecto.cliente_id", read_only=True)
    cliente_nombre = serializers.CharField(source="proyecto.cliente.nombre", read_only=True)
    proyecto_referencia = serializers.CharField(source="proyecto.referencia", read_only=True)
    proyecto_descripcion = serializers.CharField(source="proyecto.descripcion", read_only=True)
    reparto = RepartoSerializer(many=True, read_only=True)
    reemplazado_por_numero = serializers.CharField(source="reemplazado_por.numero", read_only=True, default="")

    class Meta:
        model = DocumentoCobro
        fields = [
            "id",
            "empresa_codigo",
            "proyecto",
            "proyecto_referencia",
            "proyecto_descripcion",
            "cliente",
            "cliente_nombre",
            "tipo",
            "tipo_nombre",
            "numero",
            "estado",
            "estado_nombre",
            "fecha_emision",
            "dias_pago",
            "fecha_vencimiento",
            "subtotal",
            "valor_iva",
            "total",
            "rte_fte_esperada",
            "rte_ica_esperada",
            "reparto",
            "reemplazado_por",
            "reemplazado_por_numero",
            "cufe",
            "notas",
            "creado_en",
        ]
        read_only_fields = fields


class RepartoEntradaSerializer(serializers.Serializer):
    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.all())
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0.01"))


class RegistrarDocumentoSerializer(serializers.Serializer):
    """Lo que la persona escribe. IVA, total, vencimiento y retenciones los calcula el servidor.

    Si el documento cubre varios trabajos del mismo cliente (D-26) se manda `reparto` (incluido el principal) y no
    `subtotal`: el subtotal es la suma del reparto.
    """

    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.select_related("empresa", "cliente"))
    numero = serializers.CharField(max_length=30)
    fecha_emision = serializers.DateField()
    subtotal = serializers.DecimalField(**DINERO, min_value=Decimal("0.01"), required=False)
    reparto = RepartoEntradaSerializer(many=True, required=False)
    dias_pago = serializers.IntegerField(min_value=0, max_value=365, required=False, allow_null=True)
    notas = serializers.CharField(required=False, allow_blank=True, default="")
    cufe = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    iva_dian = serializers.DecimalField(
        **DINERO, required=False, allow_null=True, help_text="IVA de la factura de la DIAN: debe cuadrar (E5-3)."
    )
    total_dian = serializers.DecimalField(
        **DINERO, required=False, allow_null=True, help_text="Total de la factura de la DIAN: debe cuadrar (E5-3)."
    )
    confirmar_numero_repetido = serializers.BooleanField(
        required=False, default=False, help_text="Cuenta de cobro con un número ya registrado (B-2)."
    )

    def validate(self, datos):
        reparto = datos.get("reparto") or []
        if reparto:
            datos["reparto"] = [(fila["proyecto"], fila["valor"]) for fila in reparto]
            datos.pop("subtotal", None)
        else:
            datos.pop("reparto", None)
            if "subtotal" not in datos:
                raise serializers.ValidationError({"subtotal": "Escriba el valor antes de IVA."})
        return datos


class ArchivoDianSerializer(serializers.Serializer):
    archivo = serializers.FileField(help_text="El .zip que llega con la factura electrónica (PDF + XML).")


class CalcularDocumentoSerializer(serializers.Serializer):
    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.select_related("empresa", "cliente"))
    fecha_emision = serializers.DateField()
    subtotal = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    dias_pago = serializers.IntegerField(min_value=0, max_value=365, required=False, allow_null=True)
