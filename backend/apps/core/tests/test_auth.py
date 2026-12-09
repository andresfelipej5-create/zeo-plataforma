import pytest
from django.urls import reverse
from rest_framework.test import APIClient

pytestmark = pytest.mark.django_db


def test_salud_responde_sin_autenticacion(api):
    r = api.get(reverse("salud"))
    assert r.status_code == 200
    assert r.json()["base_de_datos"] == "ok"


def test_api_exige_autenticacion(api):
    assert api.get(reverse("auth-yo")).status_code == 403


def test_login_con_csrf_y_consulta_usuario(crear_usuario):
    crear_usuario("mama", "Operación")
    cliente = APIClient(enforce_csrf_checks=True)
    token = cliente.get(reverse("auth-csrf")).json()["csrfToken"]
    r = cliente.post(
        reverse("auth-login"),
        {"username": "mama", "password": "clave-segura-123"},
        format="json",
        HTTP_X_CSRFTOKEN=token,
    )
    assert r.status_code == 200, r.content
    assert r.json()["roles"] == ["Operación"]
    yo = cliente.get(reverse("auth-yo")).json()
    assert yo["username"] == "mama"
    assert "terceros.add_cliente" in yo["permisos"]
    assert "terceros.delete_cliente" not in yo["permisos"]


def test_login_rechaza_sin_csrf(crear_usuario):
    crear_usuario("mama")
    cliente = APIClient(enforce_csrf_checks=True)
    r = cliente.post(reverse("auth-login"), {"username": "mama", "password": "clave-segura-123"}, format="json")
    assert r.status_code == 403


def test_login_incorrecto(api, crear_usuario):
    crear_usuario("mama")
    r = api.post(reverse("auth-login"), {"username": "mama", "password": "mala"}, format="json")
    assert r.status_code == 400
