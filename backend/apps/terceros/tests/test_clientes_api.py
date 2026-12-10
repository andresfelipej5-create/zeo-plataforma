import pytest

from apps.terceros.models import Cliente, ContactoCliente

from .factories import ClienteFactory, ContactoClienteFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/clientes/"


def detalle(cliente):
    return f"{URL}{cliente.pk}/"


# --- Permisos por rol ---------------------------------------------------------------------------------------------


def test_anonimo_no_ve_clientes(api):
    assert api.get(URL).status_code == 403


def test_contabilidad_solo_ve(api_contabilidad):
    cliente = ClienteFactory()
    assert api_contabilidad.get(URL).status_code == 200
    assert api_contabilidad.get(detalle(cliente)).status_code == 200
    assert api_contabilidad.post(URL, {"nombre": "NUEVO"}, format="json").status_code == 403
    assert api_contabilidad.patch(detalle(cliente), {"notas": "x"}, format="json").status_code == 403


def test_operacion_crea_edita_y_desactiva(api_operacion):
    r = api_operacion.post(URL, {"nombre": "  Agencia   Uno ", "dias_pago": 60}, format="json")
    assert r.status_code == 201, r.content
    datos = r.json()
    assert datos["nombre"] == "Agencia Uno"
    assert datos["activo"] is True

    r = api_operacion.patch(f"{URL}{datos['id']}/", {"telefono": "3000000000", "activo": False}, format="json")
    assert r.status_code == 200, r.content
    cliente = Cliente.objects.get(pk=datos["id"])
    assert cliente.telefono == "3000000000" and cliente.activo is False
    assert cliente.creado_por.username == "operacion"


def test_nadie_borra_clientes(api_admin):
    cliente = ClienteFactory()
    assert api_admin.delete(detalle(cliente)).status_code == 405
    assert Cliente.objects.filter(pk=cliente.pk).exists()


# --- Validaciones --------------------------------------------------------------------------------------------------


def test_nombre_duplicado_sin_importar_mayusculas(api_operacion):
    ClienteFactory(nombre="Fusion")
    r = api_operacion.post(URL, {"nombre": "FUSION"}, format="json")
    assert r.status_code == 400
    assert "Ya existe un cliente" in r.json()["nombre"][0]


def test_editar_conservando_su_propio_nombre_no_es_duplicado(api_operacion):
    cliente = ClienteFactory(nombre="Fusion")
    r = api_operacion.patch(detalle(cliente), {"nombre": "FUSION"}, format="json")
    assert r.status_code == 200, r.content


def test_nit_sin_dv_lo_calcula(api_operacion):
    r = api_operacion.post(
        URL, {"nombre": "EMPRESA NIT", "tipo_documento": "NIT", "numero_documento": "901.900.431"}, format="json"
    )
    assert r.status_code == 201, r.content
    assert r.json()["numero_documento"] == "901900431"
    assert r.json()["digito_verificacion"] == "1"


def test_nit_con_dv_incorrecto(api_operacion):
    r = api_operacion.post(
        URL,
        {"nombre": "EMPRESA NIT", "tipo_documento": "NIT", "numero_documento": "901900431", "digito_verificacion": "9"},
        format="json",
    )
    assert r.status_code == 400
    assert "debería ser 1" in r.json()["digito_verificacion"][0]


def test_documento_duplicado(api_operacion):
    ClienteFactory(nombre="PRIMERO", tipo_documento="NIT", numero_documento="901900431", digito_verificacion="1")
    r = api_operacion.post(
        URL, {"nombre": "SEGUNDO", "tipo_documento": "NIT", "numero_documento": "901.900.431"}, format="json"
    )
    assert r.status_code == 400
    assert "PRIMERO" in r.json()["numero_documento"][0]


def test_dias_pago_no_negativos(api_operacion):
    r = api_operacion.post(URL, {"nombre": "X", "dias_pago": -5}, format="json")
    assert r.status_code == 400
    assert "dias_pago" in r.json()


# --- Búsqueda y filtros --------------------------------------------------------------------------------------------


def test_busqueda_por_nombre_y_documento(api_contabilidad):
    ClienteFactory(nombre="Agencia Rio")
    ClienteFactory(nombre="Productora Sol", tipo_documento="NIT", numero_documento="800197268")
    nombres = [c["nombre"] for c in api_contabilidad.get(URL, {"search": "rio"}).json()["results"]]
    assert nombres == ["Agencia Rio"]
    nombres = [c["nombre"] for c in api_contabilidad.get(URL, {"search": "8001972"}).json()["results"]]
    assert nombres == ["Productora Sol"]


def test_filtro_activos(api_contabilidad):
    ClienteFactory(nombre="ACTIVO")
    ClienteFactory(nombre="INACTIVO", activo=False)
    nombres = [c["nombre"] for c in api_contabilidad.get(URL, {"activo": "true"}).json()["results"]]
    assert nombres == ["ACTIVO"]


# --- Contactos -----------------------------------------------------------------------------------------------------


def test_detalle_incluye_contactos(api_contabilidad):
    contacto = ContactoClienteFactory(nombre="Ana Prueba")
    datos = api_contabilidad.get(detalle(contacto.cliente)).json()
    assert [c["nombre"] for c in datos["contactos"]] == ["Ana Prueba"]


def test_operacion_crea_y_desactiva_contacto(api_operacion):
    cliente = ClienteFactory()
    r = api_operacion.post("/api/v1/contactos/", {"cliente": cliente.pk, "nombre": "Luis Prueba"}, format="json")
    assert r.status_code == 201, r.content
    r = api_operacion.patch(f"/api/v1/contactos/{r.json()['id']}/", {"activo": False}, format="json")
    assert r.status_code == 200
    assert ContactoCliente.objects.get(cliente=cliente).activo is False


def test_contacto_no_cambia_de_cliente(api_operacion):
    contacto = ContactoClienteFactory()
    otro = ClienteFactory()
    r = api_operacion.patch(f"/api/v1/contactos/{contacto.pk}/", {"cliente": otro.pk}, format="json")
    assert r.status_code == 400


def test_contactos_filtrados_por_cliente(api_contabilidad):
    propio = ContactoClienteFactory()
    ContactoClienteFactory()
    r = api_contabilidad.get("/api/v1/contactos/", {"cliente": propio.cliente_id})
    assert [c["id"] for c in r.json()["results"]] == [propio.pk]
