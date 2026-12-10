"""Serializadores de recaudos y cuentas por cobrar. Validan la entrada; las reglas están en services.py."""

from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.catalogos.models import CuentaBancaria
from apps.core.formato import montos_a_texto
from apps.core.vencimientos import dias_de_mora, estado_vencimiento, rango_mora
from apps.facturacion.models import DocumentoCobro
from apps.facturacion.serializers import DocumentoSerializer
from apps.proyectos.models import Proyecto
from apps.terceros.models import Cliente

from .models import Recaudo, RecaudoAplicacion
from .selectors import sugerencia_de_pago

DINERO = {"max_digits": 14, "decimal_places": 2}
CERO = Decimal("0")


class AplicacionRecaudoSerializer(serializers.ModelSerializer):
    """`documento` o `proyecto` (cobro sin documento, B-3)."""

    documento_numero = serializers.CharField(source="documento.numero", read_only=True, default="")
    proyecto_referencia = serializers.SerializerMethodField()

    class Meta:
        model = RecaudoAplicacion
        fields = [
            "id",
            "documento",
            "documento_numero",
            "proyecto",
            "proyecto_referencia",
            "valor_aplicado",
            "retencion_fuente",
            "retencion_ica",
            "otras_deducciones",
        ]
        read_only_fields = fields

    def get_proyecto_referencia(self, a) -> str:
        proyecto = a.documento.proyecto if a.documento_id else a.proyecto
        return proyecto.referencia if proyecto else ""


class RecaudoSerializer(serializers.ModelSerializer):
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    cliente_nombre = serializers.CharField(source="cliente.nombre", read_only=True)
    cuenta_nombre = serializers.CharField(source="cuenta.nombre", read_only=True, default="")
    medio_nombre = serializers.CharField(source="get_medio_display", read_only=True)
    aplicaciones = AplicacionRecaudoSerializer(many=True, read_only=True)

    class Meta:
        model = Recaudo
        fields = [
            "id",
            "empresa_codigo",
            "cliente",
            "cliente_nombre",
            "fecha",
            "valor_recibido",
            "medio",
            "medio_nombre",
            "cuenta",
            "cuenta_nombre",
            "referencia",
            "notas",
            "activo",
            "aplicaciones",
            "creado_en",
        ]
        read_only_fields = fields


class AplicacionEntradaSerializer(serializers.Serializer):
    """A un `documento` o, si el trabajo se cobró sin documento (efectivo o canje), a un `proyecto`."""

    documento = serializers.PrimaryKeyRelatedField(queryset=DocumentoCobro.objects.all(), required=False)
    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.all(), required=False)
    valor_aplicado = serializers.DecimalField(**DINERO, min_value=CERO, default=CERO)
    retencion_fuente = serializers.DecimalField(**DINERO, min_value=CERO, default=CERO)
    retencion_ica = serializers.DecimalField(**DINERO, min_value=CERO, default=CERO)
    otras_deducciones = serializers.DecimalField(**DINERO, min_value=CERO, default=CERO)

    def validate(self, datos):
        if ("documento" in datos) == ("proyecto" in datos):
            raise serializers.ValidationError("Indique el documento o el trabajo (uno de los dos).")
        return datos


class RegistrarRecaudoSerializer(serializers.Serializer):
    """Lo que la persona escribe. El valor recibido lo calcula el servidor (Σ dinero aplicado)."""

    cliente = serializers.PrimaryKeyRelatedField(queryset=Cliente.objects.all())
    fecha = serializers.DateField()
    medio = serializers.ChoiceField(choices=Recaudo.Medio.choices, default=Recaudo.Medio.BANCO)
    cuenta = serializers.PrimaryKeyRelatedField(queryset=CuentaBancaria.objects.all(), required=False, allow_null=True)
    referencia = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    notas = serializers.CharField(required=False, allow_blank=True, default="")
    aplicaciones = AplicacionEntradaSerializer(many=True)


class AnularDocumentoSerializer(serializers.Serializer):
    """`reemplazado_por` (opcional, B-7): la factura o cuenta de cobro que reemplaza a la anulada."""

    reemplazado_por = serializers.PrimaryKeyRelatedField(
        queryset=DocumentoCobro.objects.all(), required=False, allow_null=True, default=None
    )


class CuentaPorCobrarSerializer(DocumentoSerializer):
    """Un documento con su saldo (anotado por `selectors.con_saldo`) y su estado de vencimiento."""

    recibido = serializers.DecimalField(**DINERO, read_only=True)
    retenido = serializers.DecimalField(**DINERO, read_only=True)
    saldo = serializers.DecimalField(**DINERO, read_only=True)
    estado_pago = serializers.SerializerMethodField()
    dias = serializers.SerializerMethodField()
    rango = serializers.SerializerMethodField()
    sugerencia = serializers.SerializerMethodField()

    class Meta(DocumentoSerializer.Meta):
        fields = [
            *DocumentoSerializer.Meta.fields,
            "recibido",
            "retenido",
            "saldo",
            "estado_pago",
            "dias",
            "rango",
            "sugerencia",
        ]
        read_only_fields = fields

    def get_sugerencia(self, doc):
        """Cuánto se espera recibir (dinero y retenciones pendientes) para dejarlo en cero (RF-61)."""
        if doc.estado == DocumentoCobro.Estado.ANULADO:
            return None
        ya = {"total": doc.cubierto, "fte": doc.retenido_fte, "ica": doc.retenido_ica}
        return montos_a_texto(sugerencia_de_pago(doc, ya))

    def _hoy(self):
        return self.context.get("hoy") or timezone.localdate()

    def get_estado_pago(self, doc):
        if doc.estado == DocumentoCobro.Estado.ANULADO:
            return "ANULADO"
        return estado_vencimiento(doc.saldo, doc.fecha_vencimiento, self._hoy())

    def get_dias(self, doc):
        return dias_de_mora(doc.fecha_vencimiento, self._hoy())

    def get_rango(self, doc):
        if doc.saldo <= 0 or doc.estado == DocumentoCobro.Estado.ANULADO:
            return None
        return rango_mora(self.get_dias(doc))
