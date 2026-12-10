"""D-32: cambios después de aprobar. «Ajustar» crea una nueva versión; al aprobarla reemplaza a la anterior y el
proyecto toma el valor y el desglose nuevos, sin crear otro proyecto. Datos inventados."""

import datetime
from decimal import Decimal

import pytest

from apps.cotizaciones import services as cotizaciones
from apps.cotizaciones.models import Cotizacion
from apps.facturacion import services as facturacion
from apps.proyectos.models import Proyecto

from .test_aprobar_crea_proyecto import URL, crear_cotizacion, item

pytestmark = pytest.mark.django_db

D = Decimal


@pytest.fixture
def aprobada(api_operacion):
    cot = crear_cotizacion(api_operacion, [item("ASIST", "500000", "2"), item("EQPO", "300000")])
    r = api_operacion.post(f"{URL}{cot['id']}/aprobar/", {"fecha_inicio": "2026-09-15"}, format="json")
    assert r.status_code == 200, r.content
    return Cotizacion.objects.get(pk=cot["id"])


def ajustar(api, cot_id):
    r = api.post(f"{URL}{cot_id}/ajustar/")
    assert r.status_code == 201, r.content
    return r.json()


def test_ajustar_crea_version_en_borrador_con_los_mismos_items(api_operacion, aprobada):
    nueva = ajustar(api_operacion, aprobada.pk)
    assert nueva["numero"] == f"{aprobada.numero}-v2"
    assert (nueva["version"], nueva["version_anterior"], nueva["estado"]) == (2, aprobada.pk, "BORRADOR")
    assert [i["valor_total"] for i in nueva["items"]] == ["1000000.00", "300000.00"]
    assert [v["version"] for v in nueva["versiones"]] == [1, 2]
    aprobada.refresh_from_db()
    assert aprobada.estado == Cotizacion.Estado.APROBADA  # no cambia hasta aprobar la nueva


def test_aprobar_la_version_actualiza_el_mismo_proyecto(api_operacion, aprobada):
    proyecto = Proyecto.objects.get(cotizacion=aprobada)
    nueva = ajustar(api_operacion, aprobada.pk)
    cuerpo = {**nueva, "items": [item("ASIST", "500000", "3"), item("EQPO", "300000")]}
    r = api_operacion.put(f"{URL}{nueva['id']}/", cuerpo, format="json")
    assert r.status_code == 200, r.content
    r = api_operacion.post(f"{URL}{nueva['id']}/aprobar/", {}, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["proyecto"] == proyecto.pk

    aprobada.refresh_from_db()
    proyecto.refresh_from_db()
    assert aprobada.estado == Cotizacion.Estado.REEMPLAZADA
    assert Proyecto.objects.count() == 1
    assert proyecto.cotizacion_id == nueva["id"]
    assert proyecto.valor_neto == D("1800000.00")
    assert {d.categoria.codigo: d.valor for d in proyecto.desglose.all()} == {
        "ASIST": D("1500000.00"),
        "EQPO": D("300000.00"),
    }
    assert str(proyecto.fecha_inicio) == "2026-09-15"  # sin fechas nuevas, se mantienen


def test_tercera_version_sale_de_la_segunda(api_operacion, aprobada):
    v2 = ajustar(api_operacion, aprobada.pk)
    api_operacion.post(f"{URL}{v2['id']}/aprobar/", {}, format="json")
    v3 = ajustar(api_operacion, v2["id"])
    assert v3["numero"] == f"{aprobada.numero}-v3"
    assert v3["version"] == 3


def test_solo_una_version_abierta_y_solo_desde_aprobada(api_operacion, aprobada):
    nueva = ajustar(api_operacion, aprobada.pk)
    r = api_operacion.post(f"{URL}{aprobada.pk}/ajustar/")
    assert r.status_code == 400
    assert nueva["numero"] in r.json()["detail"]
    r = api_operacion.post(f"{URL}{nueva['id']}/ajustar/")
    assert r.status_code == 400
    assert "aprobada" in r.json()["detail"]
    # Si se rechaza la versión abierta, se puede volver a ajustar (siguiente número libre).
    api_operacion.post(f"{URL}{nueva['id']}/rechazar/")
    assert ajustar(api_operacion, aprobada.pk)["version"] == 3


def test_no_se_aprueba_una_version_por_debajo_de_lo_facturado(api_operacion, aprobada):
    proyecto = Proyecto.objects.get(cotizacion=aprobada)
    facturacion.registrar_documento(
        proyecto=proyecto, numero="900", fecha_emision=datetime.date(2026, 9, 20), subtotal=D("1200000"), usuario=None
    )
    nueva = ajustar(api_operacion, aprobada.pk)
    cuerpo = {**nueva, "items": [item("ASIST", "500000", "2")]}  # 1.000.000 < 1.200.000 facturado
    assert api_operacion.put(f"{URL}{nueva['id']}/", cuerpo, format="json").status_code == 200
    r = api_operacion.post(f"{URL}{nueva['id']}/aprobar/", {}, format="json")
    assert r.status_code == 400
    assert "ya se le facturó" in r.json()["detail"]
    # Nada cambió: la aprobación se deshizo completa.
    aprobada.refresh_from_db()
    proyecto.refresh_from_db()
    assert aprobada.estado == Cotizacion.Estado.APROBADA
    assert Cotizacion.objects.get(pk=nueva["id"]).estado == Cotizacion.Estado.BORRADOR
    assert (proyecto.cotizacion_id, proyecto.valor_neto) == (aprobada.pk, D("1300000.00"))


def test_reemplazada_no_cuenta_dos_veces_en_el_resumen(api_operacion, aprobada):
    nueva = ajustar(api_operacion, aprobada.pk)
    api_operacion.post(f"{URL}{nueva['id']}/aprobar/", {}, format="json")
    resumen = api_operacion.get(f"{URL}resumen/").json()
    assert resumen["por_estado"]["REEMPLAZADA"]["cantidad"] == 1
    assert D(resumen["valor_cotizado"]) == D(resumen["valor_aprobado"]) == Cotizacion.objects.get(pk=nueva["id"]).total


def test_numero_base():
    assert cotizaciones.numero_base("ZEO-2026-0007-v3") == "ZEO-2026-0007"
    assert cotizaciones.numero_base("ZEO-2026-0007") == "ZEO-2026-0007"
