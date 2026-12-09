"""E3-4 (D-20): estados del proyecto. Programado → en curso → realizado; cancelar; reabrir para corregir."""

import datetime
from decimal import Decimal

import pytest

from apps.facturacion import services as facturacion
from apps.proyectos import services
from apps.proyectos.models import Proyecto

from .factories import ProyectoFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/proyectos/"
E = Proyecto.Estado


def test_camino_normal_por_api(api_operacion):
    p = ProyectoFactory()
    r = api_operacion.post(f"{URL}{p.pk}/iniciar/")
    assert r.status_code == 200, r.content
    assert (r.json()["estado"], r.json()["estado_nombre"]) == ("EN_CURSO", "En curso")
    assert api_operacion.post(f"{URL}{p.pk}/realizar/").json()["estado"] == "REALIZADO"


@pytest.mark.parametrize(
    ("desde", "accion", "permitido"),
    [
        (E.PROGRAMADO, "realizar", True),  # trabajo de un día: sin pasar por "en curso"
        (E.REALIZADO, "iniciar", False),
        (E.REALIZADO, "cancelar", False),
        (E.CANCELADO, "realizar", False),
        (E.CANCELADO, "reabrir", True),
        (E.REALIZADO, "reabrir", True),
        (E.PROGRAMADO, "reabrir", False),
    ],
)
def test_transiciones(desde, accion, permitido):
    p = ProyectoFactory(estado=desde)
    if permitido:
        services.cambiar_estado(p, accion, None)
    else:
        with pytest.raises(services.ErrorProyecto, match="no se puede pasar"):
            services.cambiar_estado(p, accion, None)


def test_no_se_cancela_con_facturas_vigentes(api_operacion):
    p = ProyectoFactory()
    doc = facturacion.registrar_documento(
        proyecto=p, numero="1", fecha_emision=datetime.date(2026, 9, 1), subtotal=Decimal("100"), usuario=None
    )
    r = api_operacion.post(f"{URL}{p.pk}/cancelar/")
    assert r.status_code == 400
    assert "facturas vigentes" in r.json()["detail"]
    facturacion.anular_documento(doc, None, tiene_pagos=False)
    assert api_operacion.post(f"{URL}{p.pk}/cancelar/").json()["estado"] == "CANCELADO"


def test_el_estado_no_se_cambia_editando(api_operacion):
    p = ProyectoFactory()
    r = api_operacion.patch(f"{URL}{p.pk}/", {"estado": "REALIZADO"}, format="json")
    assert r.status_code == 200
    p.refresh_from_db()
    assert p.estado == E.PROGRAMADO


def test_permisos(api_contabilidad):
    p = ProyectoFactory()
    assert api_contabilidad.post(f"{URL}{p.pk}/iniciar/").status_code == 403
