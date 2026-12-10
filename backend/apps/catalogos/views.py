"""Catálogos de solo lectura en la API (E1-5). Se administran desde /admin/ por el Administrador."""

import datetime

from rest_framework import serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.permissions import PermisosDeModelo

from . import services
from .models import CategoriaConcepto, CuentaBancaria, ParametroTributario
from .serializers import CategoriaConceptoSerializer, CuentaBancariaSerializer, ParametroTributarioSerializer


class CategoriaConceptoViewSet(viewsets.ReadOnlyModelViewSet):
    """Categorías de concepto. `?activo=true` para poblar selectores solo con las activas."""

    queryset = CategoriaConcepto.objects.all()
    serializer_class = CategoriaConceptoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
    filterset_fields = ["activo"]


class CuentaBancariaViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = CuentaBancaria.objects.all()
    serializer_class = CuentaBancariaSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
    filterset_fields = ["activo"]


class _FechaSerializer(serializers.Serializer):
    fecha = serializers.DateField(required=False)


class ParametroTributarioViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ParametroTributario.objects.all()
    serializer_class = ParametroTributarioSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
    filterset_fields = ["codigo"]

    @action(detail=False)
    def vigentes(self, request):
        """Parámetros vigentes en `?fecha=AAAA-MM-DD` (por defecto, hoy)."""
        entrada = _FechaSerializer(data=request.query_params)
        entrada.is_valid(raise_exception=True)
        fecha = entrada.validated_data.get("fecha") or datetime.date.today()
        return Response(self.get_serializer(services.parametros_vigentes(fecha), many=True).data)
