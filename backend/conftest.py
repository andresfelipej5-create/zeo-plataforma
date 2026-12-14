"""Fixtures compartidas por todas las pruebas."""

import pytest
from django.contrib.auth.models import Group
from django.core.cache import cache
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.core.permissions import ROL_ADMINISTRADOR, ROL_CONTABILIDAD, ROL_OPERACION


@pytest.fixture(autouse=True)
def _limpiar_cache():
    """Cada prueba empieza sin intentos de ingreso acumulados (límite de intentos, P-28)."""
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def roles(db):
    call_command("configurar_roles", verbosity=0)


@pytest.fixture
def crear_usuario(db, roles, django_user_model):
    def _crear(username="usuario", rol=None, password="clave-segura-123"):
        usuario = django_user_model.objects.create_user(username=username, password=password)
        if rol:
            usuario.groups.add(Group.objects.get(name=rol))
        return usuario

    return _crear


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def api_admin(crear_usuario):
    cliente = APIClient()
    cliente.force_authenticate(crear_usuario("admin", ROL_ADMINISTRADOR))
    return cliente


@pytest.fixture
def api_operacion(crear_usuario):
    cliente = APIClient()
    cliente.force_authenticate(crear_usuario("operacion", ROL_OPERACION))
    return cliente


@pytest.fixture
def api_contabilidad(crear_usuario):
    cliente = APIClient()
    cliente.force_authenticate(crear_usuario("contabilidad", ROL_CONTABILIDAD))
    return cliente
