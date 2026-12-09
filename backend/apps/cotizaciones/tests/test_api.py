"""API de cotizaciones (E2-2, E2-3, E2-5): permisos, recálculo en el servidor, estados, consecutivo, filtros."""

import datetime

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.cotizaciones.models import Cotizacion
from apps.cotizaciones.services import siguiente_numero
from apps.terceros.tests.factories import ClienteFactory, ContactoClienteFactory, ProveedorFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/cotizaciones/"


@pytest.fixture
def asist():
    return CategoriaConcepto.objects.get(codigo="ASIST")


@pytest.fixture
def cliente():
    return ClienteFactory(nombre="AGENCIA PRUEBA")


def item(categoria, **extra):
    datos = {
        "categoria": categoria.pk,
        "descripcion": "Asistente",
        "cantidad": "2",
        "dias": "1",
        "valor_unitario": "600000",
    }
    return {**datos, **extra}


def cuerpo(cliente, categoria, empresa="ZEO", **extra):
    return {
        "empresa": empresa,
        "fecha": "2026-11-02",
        "cliente": cliente.pk,
        "referencia": "MARCA PRUEBA",
        "items": [item(categoria)],
        **extra,
    }


def crear(api, cliente, categoria, **extra):
    r = api.post(URL, cuerpo(cliente, categoria, **extra), format="json")
    assert r.status_code == 201, r.content
    return r.json()


# --- Creación y recálculo ------------------------------------------------------------------------------------------


def test_operacion_crea_y_el_servidor_calcula(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist, total="1", subtotal="1")  # totales enviados se ignoran
    assert datos["numero"] == "ZEO-2026-0001"
    assert datos["estado"] == "BORRADOR"
    assert datos["subtotal"] == "1200000.00"
    assert datos["valor_iva"] == "228000.00"
    assert datos["total"] == "1428000.00"
    assert datos["items"][0]["valor_total"] == "1200000.00"
    assert datos["pct_iva"] == "0.19000"
    assert "Jornada de 12 horas" in datos["condiciones"]


def test_contabilidad_no_crea(api_contabilidad, cliente, asist):
    assert api_contabilidad.post(URL, cuerpo(cliente, asist), format="json").status_code == 403
    assert api_contabilidad.get(URL).status_code == 200


def test_anonimo_no_ve(api):
    assert api.get(URL).status_code == 403


def test_item_proveedor_sin_proveedor_falla(api_operacion, cliente, asist):
    r = api_operacion.post(URL, cuerpo(cliente, asist, items=[item(asist, fuente="PROVEEDOR")]), format="json")
    assert r.status_code == 400
    # DRF indexa los errores de la lista por posición: {"items": {"0": {"proveedor": [...]}}}
    assert "proveedor" in r.json()["items"]["0"]


def test_item_con_proveedor_y_costo(api_operacion, cliente, asist):
    proveedor = ProveedorFactory()
    linea = item(asist, fuente="PROVEEDOR", proveedor=proveedor.pk, costo_unitario_estimado="300000")
    datos = crear(api_operacion, cliente, asist, items=[linea])
    assert datos["items"][0]["proveedor_nombre"] == proveedor.nombre
    assert datos["resumen_costos"] == {
        "costo_estimado": "600000.00",
        "margen_esperado": "600000.00",
        "items_sin_costo": 0,
    }


def test_dias_informativos_y_dia_de_viaje_al_50(api_operacion, cliente, asist):
    """T-27: los 10 días no multiplican. D-31: 2 días de viaje suman 2 × 600.000 × 50 % × 2 = 1.200.000."""
    r = api_operacion.post(URL, cuerpo(cliente, asist, items=[item(asist, dias="10", dias_viaje="2")]), format="json")
    assert r.status_code == 201, r.content
    assert r.json()["subtotal"] == "2400000.00"
    assert r.json()["items"][0]["dias"] == "10.00"
    assert r.json()["items"][0]["dias_viaje"] == "2.00"


def test_contacto_de_otro_cliente_falla(api_operacion, cliente, asist):
    ajeno = ContactoClienteFactory()
    r = api_operacion.post(URL, cuerpo(cliente, asist, contacto=ajeno.pk), format="json")
    assert r.status_code == 400
    assert "contacto" in r.json()


def test_cliente_desactivado_falla(api_operacion, asist):
    r = api_operacion.post(URL, cuerpo(ClienteFactory(activo=False), asist), format="json")
    assert r.status_code == 400


def test_jb_sin_iva(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist, empresa="JB")
    assert datos["numero"] == "JB-2026-0001"
    assert datos["valor_iva"] == "0.00"
    assert datos["total"] == datos["total_antes_iva"]


# --- Edición -------------------------------------------------------------------------------------------------------


def test_editar_borrador_recalcula(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    r = api_operacion.patch(
        f"{URL}{datos['id']}/", {"items": [item(asist, cantidad="1")], "sumar_retenciones": True}, format="json"
    )
    assert r.status_code == 200, r.content
    assert r.json()["subtotal"] == "600000.00"
    assert r.json()["valor_rte_fte"] == "24000.00"
    assert len(r.json()["items"]) == 1


def test_editar_solo_encabezado_conserva_items(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    r = api_operacion.patch(f"{URL}{datos['id']}/", {"referencia": "OTRA"}, format="json")
    assert r.status_code == 200
    assert r.json()["referencia"] == "OTRA"
    assert r.json()["subtotal"] == "1200000.00"


def test_no_se_edita_si_no_es_borrador(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    api_operacion.post(f"{URL}{datos['id']}/enviar/")
    r = api_operacion.patch(f"{URL}{datos['id']}/", {"referencia": "X"}, format="json")
    assert r.status_code == 400
    assert "borrador" in str(r.json())


def test_no_se_cambia_la_empresa(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    r = api_operacion.patch(f"{URL}{datos['id']}/", {"empresa": "JB"}, format="json")
    assert r.status_code == 400


def test_no_se_borran(api_admin, cliente, asist):
    datos = crear(api_admin, cliente, asist)
    assert api_admin.delete(f"{URL}{datos['id']}/").status_code == 405


# --- Estados -------------------------------------------------------------------------------------------------------


def test_flujo_enviar_y_aprobar(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    assert api_operacion.post(f"{URL}{datos['id']}/enviar/").json()["estado"] == "ENVIADA"
    r = api_operacion.post(f"{URL}{datos['id']}/aprobar/")
    assert r.json()["estado"] == "APROBADA"
    assert r.json()["fecha_aprobacion"] == datetime.date.today().isoformat()


def test_aprobar_dos_veces_falla(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    api_operacion.post(f"{URL}{datos['id']}/aprobar/")
    r = api_operacion.post(f"{URL}{datos['id']}/aprobar/")
    assert r.status_code == 400
    assert "aprobada" in r.json()["detail"]


def test_enviar_sin_items_falla(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist, items=[])
    r = api_operacion.post(f"{URL}{datos['id']}/enviar/")
    assert r.status_code == 400
    assert "ítem" in r.json()["detail"]


def test_rechazar(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    assert api_operacion.post(f"{URL}{datos['id']}/rechazar/").json()["estado"] == "RECHAZADA"


def test_solo_administrador_anula(api_operacion, api_admin, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    assert api_operacion.post(f"{URL}{datos['id']}/anular/").status_code == 403
    assert api_admin.post(f"{URL}{datos['id']}/anular/").json()["estado"] == "ANULADA"


def test_aprobada_no_se_anula(api_admin, cliente, asist):
    datos = crear(api_admin, cliente, asist)
    api_admin.post(f"{URL}{datos['id']}/aprobar/")
    assert api_admin.post(f"{URL}{datos['id']}/anular/").status_code == 400


def test_contabilidad_no_cambia_estados(api_operacion, api_contabilidad, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    assert api_contabilidad.post(f"{URL}{datos['id']}/aprobar/").status_code == 403


# --- Duplicar ------------------------------------------------------------------------------------------------------


def test_duplicar_crea_borrador_nuevo(api_operacion, cliente, asist):
    datos = crear(api_operacion, cliente, asist)
    api_operacion.post(f"{URL}{datos['id']}/enviar/")
    r = api_operacion.post(f"{URL}{datos['id']}/duplicar/")
    assert r.status_code == 201, r.content
    copia = r.json()
    assert copia["id"] != datos["id"]
    assert copia["estado"] == "BORRADOR"
    assert copia["numero"].startswith("ZEO-") and copia["numero"] != datos["numero"]
    assert copia["fecha"] == datetime.date.today().isoformat()
    assert copia["subtotal"] == datos["subtotal"]
    assert len(copia["items"]) == 1


# --- Consecutivo ---------------------------------------------------------------------------------------------------


def test_consecutivo_por_empresa_y_anio(api_operacion, cliente, asist):
    numeros = [crear(api_operacion, cliente, asist)["numero"] for _ in range(2)]
    numeros.append(crear(api_operacion, cliente, asist, empresa="JB")["numero"])
    numeros.append(crear(api_operacion, cliente, asist, fecha="2027-01-15")["numero"])
    assert numeros == ["ZEO-2026-0001", "ZEO-2026-0002", "JB-2026-0001", "ZEO-2027-0001"]


def test_siguiente_numero_ignora_numeros_ajenos_al_formato(cliente):
    zeo = Empresa.objects.get(codigo="ZEO")
    Cotizacion.objects.create(
        empresa=zeo,
        numero="021126-0001",
        fecha=datetime.date(2026, 11, 2),
        cliente=cliente,
        pct_iva=0,
        pct_rte_fte=0,
        pct_rte_ica=0,
    )
    assert siguiente_numero(zeo, datetime.date(2026, 11, 3)) == "ZEO-2026-0001"


# --- Lista y filtros -----------------------------------------------------------------------------------------------


def test_lista_filtra_por_empresa_estado_mes_y_busqueda(api_operacion, cliente, asist):
    a = crear(api_operacion, cliente, asist)
    crear(api_operacion, cliente, asist, empresa="JB")
    b = crear(api_operacion, ClienteFactory(nombre="PRODUCTORA SOL"), asist, fecha="2026-09-10")
    api_operacion.post(f"{URL}{a['id']}/enviar/")

    def ids(**params):
        return {c["id"] for c in api_operacion.get(URL, params).json()["results"]}

    assert len(ids(empresa="ZEO")) == 2
    assert ids(estado="ENVIADA") == {a["id"]}
    assert ids(anio=2026, mes=9) == {b["id"]}
    assert ids(search="sol") == {b["id"]}
    fila = api_operacion.get(URL, {"search": "sol"}).json()["results"][0]
    assert fila["cliente_nombre"] == "PRODUCTORA SOL" and fila["empresa_codigo"] == "ZEO"


# --- Vista previa --------------------------------------------------------------------------------------------------


def test_vista_previa_usa_el_mismo_calculo(api_operacion):
    r = api_operacion.post(
        f"{URL}vista-previa/",
        {
            "empresa": "ZEO",
            "fecha": "2026-11-02",
            "sumar_retenciones": True,
            "items": [
                {"cantidad": "1", "dias": "1", "valor_unitario": "4445000"},
                {"cantidad": "0", "valor_unitario": "0"},
            ],
        },
        format="json",
    )
    assert r.status_code == 200, r.content
    assert r.json()["total"] == "5552229.05"
    assert r.json()["totales_items"] == ["4445000.00", "0.00"]
    assert not Cotizacion.objects.exists()


def test_vista_previa_exige_permiso(api_contabilidad):
    r = api_contabilidad.post(
        f"{URL}vista-previa/", {"empresa": "ZEO", "fecha": "2026-11-02", "items": []}, format="json"
    )
    assert r.status_code == 403
