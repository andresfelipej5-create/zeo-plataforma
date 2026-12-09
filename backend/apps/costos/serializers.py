"""Serializadores de costos y pagos a proveedores. Validan la entrada; las reglas están en services.py."""

from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from apps.catalogos.models import CategoriaConcepto, CuentaBancaria
from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.terceros.models import Proveedor

from . import selectors, services
from .models import CostoProyecto, PagoProveedor, PagoProveedorAplicacion

DINERO = {"max_digits": 14, "decimal_places": 2}
CENTAVO = Decimal("0.01")


class CostoSerializer(serializers.ModelSerializer):
    """Costo de un proyecto con lo pagado, el saldo, el vencimiento y su estado (calculados, no guardados)."""

    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.all())
    proyecto_cliente = serializers.CharField(source="proyecto.cliente.nombre", read_only=True, default="")
    proyecto_referencia = serializers.CharField(source="proyecto.referencia", read_only=True, default="")
    proyecto_descripcion = serializers.CharField(source="proyecto.descripcion", read_only=True, default="")
    empresa = serializers.PrimaryKeyRelatedField(
        queryset=Empresa.objects.all(),
        required=False,
        allow_null=True,
        help_text="La que paga (B-5). Si no se envía: la del proyecto.",
    )
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    proveedor = serializers.PrimaryKeyRelatedField(queryset=Proveedor.objects.all())
    proveedor_nombre = serializers.CharField(source="proveedor.nombre", read_only=True)
    categoria = serializers.PrimaryKeyRelatedField(queryset=CategoriaConcepto.objects.filter(activo=True))
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    pagado = serializers.SerializerMethodField()
    saldo = serializers.SerializerMethodField()
    vencimiento = serializers.SerializerMethodField()
    estado_pago = serializers.SerializerMethodField()
    por_confirmar = serializers.SerializerMethodField()

    class Meta:
        model = CostoProyecto
        fields = [
            "id",
            "proyecto",
            "proyecto_cliente",
            "proyecto_referencia",
            "proyecto_descripcion",
            "empresa",
            "empresa_codigo",
            "proveedor",
            "proveedor_nombre",
            "categoria",
            "categoria_nombre",
            "descripcion",
            "valor",
            "fecha",
            "numero_documento",
            "notas",
            "activo",
            "pagado",
            "saldo",
            "vencimiento",
            "estado_pago",
            "por_confirmar",
            "creado_en",
        ]
        read_only_fields = ["activo", "creado_en"]

    def get_por_confirmar(self, obj) -> bool:
        """B-9: el Excel lo da por pagado sin un egreso que lo pruebe (solo viene anotado en las listas)."""
        return bool(getattr(obj, "por_confirmar", False))

    def _pagado(self, obj) -> Decimal:
        pagado = getattr(obj, "pagado", None)
        return pagado if pagado is not None else selectors.pagado_de(obj)

    def get_pagado(self, obj) -> str:
        return str(self._pagado(obj).quantize(CENTAVO))

    def get_saldo(self, obj) -> str:
        return str((obj.valor - self._pagado(obj)).quantize(CENTAVO))

    def get_vencimiento(self, obj):
        return selectors.fecha_vencimiento(obj.fecha, obj.proveedor)

    def get_estado_pago(self, obj) -> str:
        return selectors.estado_pago(
            obj.valor - self._pagado(obj), selectors.fecha_vencimiento(obj.fecha, obj.proveedor), timezone.localdate()
        )

    def _guardar(self, datos, costo=None):
        try:
            return services.guardar_costo(datos=datos, usuario=self.context["request"].user, costo=costo)
        except services.ErrorCosto as error:
            raise serializers.ValidationError({"detail": str(error)}) from error

    def create(self, datos):
        return self._guardar(datos)

    def update(self, instancia, datos):
        return self._guardar(datos, costo=instancia)


class LineaCostoSerializer(serializers.Serializer):
    proveedor = serializers.PrimaryKeyRelatedField(queryset=Proveedor.objects.all())
    categoria = serializers.PrimaryKeyRelatedField(queryset=CategoriaConcepto.objects.filter(activo=True))
    descripcion = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    fecha = serializers.DateField()
    numero_documento = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")


class RegistrarCostosSerializer(serializers.Serializer):
    """Varios costos de un proyecto de una vez (los que se traen de la cotización)."""

    proyecto = serializers.PrimaryKeyRelatedField(queryset=Proyecto.objects.all())
    costos = LineaCostoSerializer(many=True, allow_empty=False)


class AplicacionSerializer(serializers.ModelSerializer):
    costo_descripcion = serializers.CharField(source="costo.descripcion", read_only=True)
    categoria_nombre = serializers.CharField(source="costo.categoria.nombre", read_only=True)
    proyecto = serializers.IntegerField(source="costo.proyecto_id", read_only=True)
    proyecto_cliente = serializers.CharField(source="costo.proyecto.cliente.nombre", read_only=True, default="")
    proyecto_referencia = serializers.CharField(source="costo.proyecto.referencia", read_only=True, default="")

    class Meta:
        model = PagoProveedorAplicacion
        fields = [
            "costo",
            "valor",
            "retencion_fuente",
            "retencion_ica",
            "costo_descripcion",
            "categoria_nombre",
            "proyecto",
            "proyecto_cliente",
            "proyecto_referencia",
        ]


class PagoSerializer(serializers.ModelSerializer):
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    proveedor_nombre = serializers.CharField(source="proveedor.nombre", read_only=True)
    cuenta_nombre = serializers.CharField(source="cuenta.nombre", read_only=True, default="")
    aplicaciones = AplicacionSerializer(many=True, read_only=True)

    class Meta:
        model = PagoProveedor
        fields = [
            "id",
            "empresa_codigo",
            "proveedor",
            "proveedor_nombre",
            "fecha",
            "valor",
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
    """`valor`: dinero que sale. Retenciones practicadas al proveedor (B-4), opcionales."""

    costo = serializers.PrimaryKeyRelatedField(queryset=CostoProyecto.objects.all())
    valor = serializers.DecimalField(**DINERO, min_value=CENTAVO)
    retencion_fuente = serializers.DecimalField(**DINERO, min_value=Decimal("0"), default=Decimal("0"))
    retencion_ica = serializers.DecimalField(**DINERO, min_value=Decimal("0"), default=Decimal("0"))


class RegistrarPagoSerializer(serializers.Serializer):
    """Entrada para registrar un pago. El valor del pago no se envía: es la suma de las aplicaciones."""

    proveedor = serializers.PrimaryKeyRelatedField(queryset=Proveedor.objects.all())
    fecha = serializers.DateField()
    cuenta = serializers.PrimaryKeyRelatedField(queryset=CuentaBancaria.objects.all(), required=False, allow_null=True)
    referencia = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    notas = serializers.CharField(required=False, allow_blank=True, default="")
    aplicaciones = AplicacionEntradaSerializer(many=True, allow_empty=False)
