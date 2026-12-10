"""Filtro global ZËO / JB / ambas (E1-2)."""

from decimal import Decimal

import pytest
from rest_framework import serializers, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIRequestFactory, force_authenticate

from apps.core.filters import FiltroEmpresaMixin, filtrar_por_empresa
from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.terceros.tests.factories import ClienteFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def proyectos():
    cliente = ClienteFactory()
    zeo, jb = Empresa.objects.get(codigo="ZEO"), Empresa.objects.get(codigo="JB")
    return [
        Proyecto.objects.create(empresa=empresa, cliente=cliente, anio=2026, mes=1, valor_neto=Decimal("100"))
        for empresa in (zeo, zeo, jb)
    ]


@pytest.mark.parametrize(("codigo", "esperados"), [("ZEO", 2), ("jb", 1), ("", 3), (None, 3), ("AMBAS", 3)])
def test_filtrar_por_empresa(proyectos, codigo, esperados):
    assert filtrar_por_empresa(Proyecto.objects.all(), codigo).count() == esperados


def test_empresa_desconocida_falla(proyectos):
    with pytest.raises(ValidationError):
        filtrar_por_empresa(Proyecto.objects.all(), "OTRA")


class _ProyectoSerializer(serializers.ModelSerializer):
    class Meta:
        model = Proyecto
        fields = ["id"]


class _ProyectoViewSet(FiltroEmpresaMixin, viewsets.ReadOnlyModelViewSet):
    queryset = Proyecto.objects.all()
    serializer_class = _ProyectoSerializer
    pagination_class = None


def test_mixin_aplica_el_parametro_de_la_url(proyectos, crear_usuario):
    vista = _ProyectoViewSet.as_view({"get": "list"})
    peticion = APIRequestFactory().get("/x/", {"empresa": "JB"})
    force_authenticate(peticion, user=crear_usuario("admin", "Administrador"))
    respuesta = vista(peticion)
    assert [p["id"] for p in respuesta.data] == [proyectos[2].pk]
