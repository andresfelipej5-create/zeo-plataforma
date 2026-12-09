"""Historial de cotizaciones: filtros por fecha, resumen por estado y número sugerido."""

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.cotizaciones.models import Cotizacion
from apps.terceros.tests.factories import ClienteFactory, ContactoClienteFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/cotizaciones/"


@pytest.fixture
def asist():
    return CategoriaConcepto.objects.get(codigo="ASIST")


def crear(api, cliente, categoria, fecha="2026-11-02", empresa="ZEO", tarifa="500000", **extra):
    cuerpo = {
        "empresa": empresa,
        "fecha": fecha,
        "cliente": cliente.pk,
        "items": [
            {
                "categoria": categoria.pk,
                "descripcion": "Asistente",
                "cantidad": "1",
                "dias": "1",
                "valor_unitario": tarifa,
            }
        ],
        **extra,
    }
    r = api.post(URL, cuerpo, format="json")
    assert r.status_code == 201, r.content
    return r.json()


def test_dos_items_de_500_mil_suman_un_millon(api_operacion, asist):
    """Caso reportado por Andrés: 2 ítems de $500.000 (1 unidad × 1 día) → subtotal $1.000.000."""
    cliente = ClienteFactory()
    item = {"categoria": asist.pk, "descripcion": "Asistente", "cantidad": "1", "dias": "1", "valor_unitario": "500000"}
    r = api_operacion.post(
        URL,
        {"empresa": "JB", "fecha": "2026-11-02", "cliente": cliente.pk, "items": [item, item]},
        format="json",
    )
    assert r.status_code == 201, r.content
    assert r.json()["subtotal"] == "1000000.00"
    assert r.json()["total"] == "1000000.00"  # JB no cobra IVA


def test_filtro_desde_hasta_incluye_los_extremos(api_operacion, asist):
    cliente = ClienteFactory()
    for fecha in ("2026-01-31", "2026-02-01", "2026-02-28", "2026-03-01"):
        crear(api_operacion, cliente, asist, fecha=fecha)
    r = api_operacion.get(URL, {"desde": "2026-02-01", "hasta": "2026-02-28"})
    assert sorted(c["fecha"] for c in r.json()["results"]) == ["2026-02-01", "2026-02-28"]


def test_resumen_por_estado_con_filtros(api_admin, asist):
    uno, otro = ClienteFactory(), ClienteFactory()
    a = crear(api_admin, uno, asist, tarifa="100000")
    b = crear(api_admin, uno, asist, tarifa="200000")
    c = crear(api_admin, uno, asist, tarifa="300000")
    d = crear(api_admin, uno, asist, tarifa="400000")
    crear(api_admin, otro, asist, tarifa="999000")  # otro cliente: no debe contar
    api_admin.post(f"{URL}{a['id']}/aprobar/")
    api_admin.post(f"{URL}{b['id']}/enviar/")
    api_admin.post(f"{URL}{b['id']}/rechazar/")
    api_admin.post(f"{URL}{c['id']}/enviar/")
    api_admin.post(f"{URL}{d['id']}/anular/")

    r = api_admin.get(f"{URL}resumen/", {"cliente": uno.pk})
    assert r.status_code == 200
    datos = r.json()
    assert datos["total_cantidad"] == 4
    assert datos["por_estado"]["APROBADA"] == {"cantidad": 1, "valor": "119000.00"}
    assert datos["por_estado"]["RECHAZADA"]["cantidad"] == 1
    assert datos["por_estado"]["ENVIADA"]["cantidad"] == 1
    assert datos["por_estado"]["ANULADA"]["cantidad"] == 1
    assert datos["por_estado"]["BORRADOR"] == {"cantidad": 0, "valor": "0.00"}
    # Cotizado = aprobada + rechazada + enviada (sin la anulada), con IVA.
    assert datos["valor_cotizado"] == "714000.00"
    assert datos["valor_aprobado"] == "119000.00"
    assert datos["tasa_aprobacion"] == 50


def test_resumen_sin_respuestas_no_tiene_tasa(api_operacion):
    datos = api_operacion.get(f"{URL}resumen/").json()
    assert datos["total_cantidad"] == 0
    assert datos["tasa_aprobacion"] is None


def test_resumen_respeta_empresa(api_operacion, asist):
    cliente = ClienteFactory()
    crear(api_operacion, cliente, asist, empresa="ZEO")
    crear(api_operacion, cliente, asist, empresa="JB")
    assert api_operacion.get(f"{URL}resumen/", {"empresa": "JB"}).json()["total_cantidad"] == 1


def test_numero_sugerido_no_reserva(api_operacion, asist):
    r = api_operacion.get(f"{URL}siguiente-numero/", {"empresa": "ZEO", "fecha": "2026-05-04"})
    assert r.json() == {"numero": "ZEO-2026-0001"}
    # Preguntar dos veces no gasta números.
    assert api_operacion.get(f"{URL}siguiente-numero/", {"empresa": "ZEO", "fecha": "2026-05-04"}).json() == {
        "numero": "ZEO-2026-0001"
    }
    crear(api_operacion, ClienteFactory(), asist, fecha="2026-05-04")
    r = api_operacion.get(f"{URL}siguiente-numero/", {"empresa": "ZEO", "fecha": "2026-05-04"})
    assert r.json() == {"numero": "ZEO-2026-0002"}


def test_numero_sugerido_valida_parametros(api_operacion):
    assert api_operacion.get(f"{URL}siguiente-numero/", {"empresa": "XX", "fecha": "2026-05-04"}).status_code == 400
    assert api_operacion.get(f"{URL}siguiente-numero/").status_code == 400


def test_contabilidad_ve_historial(api_contabilidad):
    assert api_contabilidad.get(f"{URL}resumen/").status_code == 200


def test_detalle_trae_datos_para_el_documento(api_operacion, asist):
    cliente = ClienteFactory(
        razon_social="Agencia Prueba SAS", tipo_documento="NIT", numero_documento="900123456", digito_verificacion="7"
    )
    contacto = ContactoClienteFactory(cliente=cliente, cargo="Productora", email="p@prueba.co")
    datos = crear(api_operacion, cliente, asist, contacto=contacto.pk)
    doc = api_operacion.get(f"{URL}{datos['id']}/").json()["documento"]
    assert doc["cliente_razon_social"] == "Agencia Prueba SAS"
    assert doc["cliente_documento"] == "900123456-7"
    assert doc["contacto_cargo"] == "Productora"
    assert doc["empresa_persona_natural"] is False
    assert Cotizacion.objects.count() == 1
