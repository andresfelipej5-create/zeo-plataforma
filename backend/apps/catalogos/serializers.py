from rest_framework import serializers

from .models import CategoriaConcepto, CuentaBancaria, ParametroTributario


class CategoriaConceptoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CategoriaConcepto
        fields = ["id", "codigo", "nombre", "orden", "activo"]


class CuentaBancariaSerializer(serializers.ModelSerializer):
    class Meta:
        model = CuentaBancaria
        fields = ["id", "codigo", "nombre", "entidad", "activo"]


class ParametroTributarioSerializer(serializers.ModelSerializer):
    codigo_nombre = serializers.CharField(source="get_codigo_display", read_only=True)

    class Meta:
        model = ParametroTributario
        fields = [
            "id",
            "codigo",
            "codigo_nombre",
            "porcentaje",
            "base_minima",
            "vigente_desde",
            "vigente_hasta",
            "notas",
        ]
