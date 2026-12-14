"""Piezas del sitio publicado: usuarios de demostración y entrega de la app React."""

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import Client, override_settings

from config.spa import app_react

pytestmark = pytest.mark.django_db


def test_crear_usuarios_demo_crea_y_actualiza(monkeypatch):
    call_command("configurar_roles")
    monkeypatch.setenv("ZEO_ADMIN_USUARIO", "admin-prueba")
    monkeypatch.setenv("ZEO_ADMIN_CLAVE", "clave-admin-123")
    monkeypatch.setenv("ZEO_DEMO_USUARIO", "cliente-prueba")
    monkeypatch.setenv("ZEO_DEMO_CLAVE", "clave-demo-123")
    call_command("crear_usuarios_demo")

    Usuario = get_user_model()
    admin = Usuario.objects.get(username="admin-prueba")
    demo = Usuario.objects.get(username="cliente-prueba")
    assert admin.is_superuser and admin.is_staff and admin.check_password("clave-admin-123")
    assert not demo.is_staff and not demo.is_superuser
    assert list(demo.groups.values_list("name", flat=True)) == ["Administrador"]

    # Segunda corrida: no duplica y cambia la clave.
    monkeypatch.setenv("ZEO_DEMO_CLAVE", "otra-clave-456")
    call_command("crear_usuarios_demo")
    assert Usuario.objects.filter(username="cliente-prueba").count() == 1
    assert Usuario.objects.get(username="cliente-prueba").check_password("otra-clave-456")


def test_crear_usuarios_demo_sin_variables_no_crea_nada(monkeypatch):
    for nombre in ("ZEO_ADMIN_USUARIO", "ZEO_ADMIN_CLAVE", "ZEO_DEMO_USUARIO", "ZEO_DEMO_CLAVE"):
        monkeypatch.delenv(nombre, raising=False)
    call_command("crear_usuarios_demo")
    assert get_user_model().objects.count() == 0


def test_app_react_entrega_index(tmp_path, rf):
    (tmp_path / "index.html").write_text("<div id='root'></div>", encoding="utf-8")
    with override_settings(FRONTEND_DIST_DIR=tmp_path):
        r = app_react(rf.get("/cotizaciones"))
    assert r.status_code == 200
    assert b"root" in r.content


def test_app_react_sin_compilar_responde_404(tmp_path, rf):
    with override_settings(FRONTEND_DIST_DIR=tmp_path):
        assert app_react(rf.get("/")).status_code == 404


def test_sin_frontend_compilado_la_raiz_no_existe():
    # En desarrollo/pruebas no se registra la ruta de la app React: Vite la sirve.
    assert Client().get("/").status_code == 404
