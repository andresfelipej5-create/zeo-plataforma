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


def test_sin_sesion_responde_con_codigo_para_volver_a_ingresar(api):
    r = api.get(reverse("auth-yo"))
    assert r.status_code == 403
    assert r.json() == {"detail": "Su sesión se cerró. Ingrese de nuevo para continuar.", "codigo": "sin_sesion"}


def test_csrf_fallido_responde_json_en_espanol(crear_usuario):
    crear_usuario("mama")
    cliente = APIClient(enforce_csrf_checks=True)
    r = cliente.post(reverse("auth-login"), {"username": "mama", "password": "clave-segura-123"}, format="json")
    assert r.status_code == 403
    assert r.json()["codigo"] == "csrf"


def test_csrf_fallido_con_sesion_abierta_tambien_lleva_codigo(crear_usuario):
    usuario = crear_usuario("mama", "Operación")
    cliente = APIClient(enforce_csrf_checks=True)
    cliente.force_login(usuario)
    r = cliente.post("/api/v1/clientes/", {"nombre": "CLIENTE PRUEBA"}, format="json")
    assert r.status_code == 403
    assert r.json()["codigo"] == "csrf"


def test_salir_con_la_sesion_vencida_no_falla(api):
    assert api.post(reverse("auth-logout")).status_code == 204


def test_limite_de_intentos_por_usuario(api, crear_usuario, settings):
    crear_usuario("mama")
    # Los ingresos correctos no cuentan y borran los fallos anteriores.
    for _ in range(5):
        api.post(reverse("auth-login"), {"username": "mama", "password": "mala"}, format="json")
    assert (
        api.post(reverse("auth-login"), {"username": "mama", "password": "clave-segura-123"}, format="json").status_code
        == 200
    )
    api.post(reverse("auth-logout"))
    # D-24: más de 6 intentos fallidos bloquea.
    for _ in range(6):
        r = api.post(reverse("auth-login"), {"username": "Mama", "password": "mala"}, format="json")
        assert r.status_code == 400
    r = api.post(reverse("auth-login"), {"username": "mama", "password": "clave-segura-123"}, format="json")
    assert r.status_code == 429
    assert r.json()["codigo"] == "demasiados_intentos"
    assert r.json()["detail"].startswith("Demasiados intentos seguidos. Espere ")
    # Otro usuario desde el mismo equipo todavía puede ingresar.
    crear_usuario("johan")
    r = api.post(reverse("auth-login"), {"username": "johan", "password": "clave-segura-123"}, format="json")
    assert r.status_code == 200


def test_la_documentacion_de_la_api_exige_sesion(api, api_admin):
    assert api.get(reverse("schema")).status_code == 403
    assert api_admin.get(reverse("schema")).status_code == 200
