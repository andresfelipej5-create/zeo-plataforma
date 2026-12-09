import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.terceros.models import Proveedor, ProveedorDatosSensibles

from .factories import ProveedorFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/proveedores/"
CAMPOS_SENSIBLES = {"datos_sensibles", "banco", "numero_cuenta", "tipo_cuenta", "fecha_nacimiento", "direccion", "eps"}


def test_contabilidad_solo_ve(api_contabilidad):
    proveedor = ProveedorFactory()
    assert api_contabilidad.get(URL).status_code == 200
    assert api_contabilidad.post(URL, {"nombre": "NUEVO"}, format="json").status_code == 403
    assert api_contabilidad.patch(f"{URL}{proveedor.pk}/", {"notas": "x"}, format="json").status_code == 403


def test_operacion_crea_con_categorias_y_dias_credito(api_operacion):
    asist, transp = CategoriaConcepto.objects.filter(codigo__in=["ASIST", "TRANSP"]).order_by("codigo")
    r = api_operacion.post(
        URL,
        {
            "nombre": "Asistente Prueba",
            "condicion_pago": "DIAS_CREDITO",
            "dias_credito": 30,
            "categorias": [asist.pk, transp.pk],
        },
        format="json",
    )
    assert r.status_code == 201, r.content
    datos = r.json()
    assert datos["dias_credito"] == 30
    assert sorted(datos["categorias_nombres"]) == ["Asistencia", "Transporte"]


def test_dias_credito_se_editan_a_mano(api_operacion):
    proveedor = ProveedorFactory(condicion_pago="DIAS_CREDITO", dias_credito=30)
    r = api_operacion.patch(f"{URL}{proveedor.pk}/", {"dias_credito": 45}, format="json")
    assert r.status_code == 200
    proveedor.refresh_from_db()
    assert proveedor.dias_credito == 45


def test_dias_credito_no_negativos(api_operacion):
    r = api_operacion.post(URL, {"nombre": "X", "condicion_pago": "DIAS_CREDITO", "dias_credito": -1}, format="json")
    assert r.status_code == 400
    assert "dias_credito" in r.json()


def test_condicion_dias_credito_exige_los_dias(api_operacion):
    r = api_operacion.post(URL, {"nombre": "X", "condicion_pago": "DIAS_CREDITO"}, format="json")
    assert r.status_code == 400
    assert "dias_credito" in r.json()


def test_nombre_duplicado(api_operacion):
    ProveedorFactory(nombre="Luces Prueba")
    r = api_operacion.post(URL, {"nombre": "LUCES PRUEBA"}, format="json")
    assert r.status_code == 400
    assert "Ya existe un proveedor" in r.json()["nombre"][0]


def test_no_expone_datos_sensibles(api_admin):
    proveedor = ProveedorFactory()
    ProveedorDatosSensibles.objects.create(proveedor=proveedor, banco="BANCO INVENTADO", numero_cuenta="000")
    lista = api_admin.get(URL).json()["results"][0]
    detalle = api_admin.get(f"{URL}{proveedor.pk}/").json()
    for datos in (lista, detalle):
        assert not CAMPOS_SENSIBLES & set(datos)
        assert "BANCO INVENTADO" not in str(datos)


def test_no_se_borran(api_admin):
    proveedor = ProveedorFactory()
    assert api_admin.delete(f"{URL}{proveedor.pk}/").status_code == 405
    assert Proveedor.objects.filter(pk=proveedor.pk).exists()


def test_filtro_por_categoria(api_contabilidad):
    asist = CategoriaConcepto.objects.get(codigo="ASIST")
    con = ProveedorFactory(nombre="CON ASIST")
    con.categorias.add(asist)
    ProveedorFactory(nombre="SIN ASIST")
    nombres = [p["nombre"] for p in api_contabilidad.get(URL, {"categorias": asist.pk}).json()["results"]]
    assert nombres == ["CON ASIST"]
