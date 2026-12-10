"""Serializadores de egresos y gastos fijos. Validan la entrada; las reglas están en services.py."""

import datetime
from decimal import Decimal

from rest_framework import serializers

from apps.catalogos.models import CuentaBancaria
from apps.core.models import Empresa
from apps.terceros.models import Proveedor

from . import services
from .models import CategoriaEgreso, Egreso, GastoFijo

DINERO = {"max_digits": 14, "decimal_places": 2}


class PeriodoField(serializers.CharField):
    """Mes como 'AAAA-MM' → primer día del mes."""

    def to_internal_value(self, data):
        texto = super().to_internal_value(data)
        try:
            return datetime.datetime.strptime(texto, "%Y-%m").date()
        except ValueError as error:
            raise serializers.ValidationError("Use el mes como AAAA-MM, p. ej. 2026-10.") from error


class CategoriaEgresoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CategoriaEgreso
        fields = ["id", "codigo", "nombre", "descripcion", "es_gasto_fijo", "orden", "activo"]


class EgresoSerializer(serializers.ModelSerializer):
    """Egreso con los nombres que necesita la pantalla. `empresa` se envía por código (ZEO o JB)."""

    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.all())
    categoria = serializers.PrimaryKeyRelatedField(
        queryset=CategoriaEgreso.objects.all(),
        required=False,
        help_text="Obligatoria, salvo si paga un gasto fijo: entonces se toma la del gasto fijo.",
    )
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    cuenta = serializers.PrimaryKeyRelatedField(queryset=CuentaBancaria.objects.all(), required=False, allow_null=True)
    cuenta_nombre = serializers.CharField(source="cuenta.nombre", read_only=True, default="")
    proveedor = serializers.PrimaryKeyRelatedField(queryset=Proveedor.objects.all(), required=False, allow_null=True)
    proveedor_nombre = serializers.CharField(source="proveedor.nombre", read_only=True, default="")
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0.01"))
    gasto_fijo = serializers.PrimaryKeyRelatedField(queryset=GastoFijo.objects.all(), required=False, allow_null=True)
    gasto_fijo_concepto = serializers.CharField(source="gasto_fijo.concepto", read_only=True, default="")
    pagado_a = serializers.SerializerMethodField()

    class Meta:
        model = Egreso
        fields = [
            "id",
            "empresa",
            "fecha",
            "categoria",
            "categoria_nombre",
            "concepto",
            "valor",
            "cuenta",
            "cuenta_nombre",
            "proveedor",
            "proveedor_nombre",
            "beneficiario",
            "pagado_a",
            "gasto_fijo",
            "gasto_fijo_concepto",
            "referencia",
            "notas",
            "activo",
            "creado_en",
        ]
        read_only_fields = ["activo", "creado_en"]

    def get_pagado_a(self, obj) -> str:
        """A quién se le pagó, para mostrar: el proveedor o, si no hay, el nombre escrito."""
        return obj.proveedor.nombre if obj.proveedor_id else obj.beneficiario

    def _guardar(self, datos, egreso=None):
        try:
            return services.guardar_egreso(datos=datos, usuario=self.context["request"].user, egreso=egreso)
        except services.ErrorEgreso as error:
            raise serializers.ValidationError({"detail": str(error)}) from error

    def create(self, datos):
        return self._guardar(datos)

    def update(self, instancia, datos):
        return self._guardar(datos, egreso=instancia)


class GastoFijoSerializer(serializers.ModelSerializer):
    """Gasto fijo con su valor mensual. `activo=false` lo desactiva (ya no se paga); no se borra."""

    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.all())
    categoria = serializers.PrimaryKeyRelatedField(queryset=CategoriaEgreso.objects.all())
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    dia_pago = serializers.IntegerField(min_value=1, max_value=31, required=False, allow_null=True)

    class Meta:
        model = GastoFijo
        fields = [
            "id",
            "empresa",
            "categoria",
            "categoria_nombre",
            "concepto",
            "valor",
            "dia_pago",
            "notas",
            "activo",
            "creado_en",
        ]
        read_only_fields = ["creado_en"]

    def _guardar(self, datos, gasto=None):
        try:
            return services.guardar_gasto_fijo(datos=datos, usuario=self.context["request"].user, gasto=gasto)
        except services.ErrorEgreso as error:
            raise serializers.ValidationError({"detail": str(error)}) from error

    def create(self, datos):
        return self._guardar(datos)

    def update(self, instancia, datos):
        return self._guardar(datos, gasto=instancia)


class MesSerializer(serializers.Serializer):
    periodo = PeriodoField()


class PrepararMesSerializer(serializers.Serializer):
    """`empresa` vacía o AMBAS = las dos empresas."""

    periodo = PeriodoField()
    empresa = serializers.CharField(required=False, allow_blank=True, default="")


class PlanMesSerializer(serializers.Serializer):
    periodo = PeriodoField()
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
