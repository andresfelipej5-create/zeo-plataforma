"""T-67, caso 10 (seguridad) y API del control tributario: permisos por rol, acceso por empresa, validaciones, Excel."""

import datetime
import io
from decimal import Decimal

import pytest
from openpyxl import load_workbook
from rest_framework.test import APIClient

from apps.core.models import Empresa
from apps.core.permissions import ROL_CONTABILIDAD
from apps.facturacion.tests.factories import documento
from apps.tributario import obligaciones, services
from apps.tributario.models import AccesoTributario, ObligacionTributaria

pytestmark = pytest.mark.django_db
URL = "/api/v1/tributario/"


def cliente_de(usuario):
    c = APIClient()
    c.force_authenticate(usuario)
    return c


@pytest.fixture
def contador(crear_usuario):
    """Usuario de Contabilidad con acceso solo a JB."""
    u = crear_usuario("contador", ROL_CONTABILIDAD)
    AccesoTributario.objects.create(usuario=u, empresa=Empresa.objects.get(codigo="JB"))
    return cliente_de(u)


@pytest.fixture
def obligacion_zeo():
    zeo = Empresa.objects.get(codigo="ZEO")
    services.guardar_perfil(zeo, {"periodicidad_iva": "BIMESTRAL"}, None)
    obligaciones.generar(zeo, 2026)
    return ObligacionTributaria.objects.filter(empresa=zeo).first()


# --- Caso 10: nadie ve la información tributaria de otra empresa sin autorización --------------------------------


def test_sin_sesion_no_entra(api):
    assert api.get(f"{URL}tablero/?empresa=ZEO").status_code in (401, 403)


def test_operacion_no_tiene_el_modulo(api_operacion):
    assert api_operacion.get(f"{URL}tablero/?empresa=ZEO").status_code == 403


def test_contabilidad_sin_acceso_a_la_empresa_no_ve_nada(api_contabilidad):
    assert api_contabilidad.get(f"{URL}tablero/?empresa=ZEO").status_code == 403
    assert api_contabilidad.get(f"{URL}empresas/").json() == []


def test_contabilidad_ve_solo_la_empresa_autorizada(contador, obligacion_zeo):
    assert contador.get(f"{URL}tablero/?empresa=JB").status_code == 200
    assert contador.get(f"{URL}iva/?empresa=ZEO").status_code == 403
    assert contador.get(f"{URL}exportar/?empresa=ZEO").status_code == 403
    assert [e["codigo"] for e in contador.get(f"{URL}empresas/").json()] == ["JB"]
    # Por id tampoco: una obligación de ZËO no se lee ni se cambia.
    assert contador.get(f"{URL}obligaciones/{obligacion_zeo.pk}/").status_code == 403
    r = contador.post(f"{URL}obligaciones/{obligacion_zeo.pk}/declarar/",
                      {"valor_declarado": "0", "fecha_presentacion": "2026-03-01"}, format="json")  # fmt: skip
    assert r.status_code == 403
    obligacion_zeo.refresh_from_db()
    assert obligacion_zeo.estado == "PENDIENTE"


def test_no_se_mezclan_empresas(api_admin):
    r = api_admin.get(f"{URL}tablero/?empresa=AMBAS")
    assert r.status_code == 400
    assert "contribuyente" in str(r.json())
    assert api_admin.get(f"{URL}tablero/").status_code == 400


def test_empresa_inexistente_no_revela_nada(api_admin):
    assert api_admin.get(f"{URL}tablero/?empresa=OTRA").status_code == 403


def test_contabilidad_registra_pero_no_borra(contador):
    r = contador.post(f"{URL}reservas/?empresa=JB", {"tipo": "RENTA"}, format="json")
    assert r.status_code == 201
    assert contador.delete(f"{URL}reservas/?empresa=JB").status_code == 405


def test_valores_manipulados_se_rechazan(api_admin):
    reserva = api_admin.post(f"{URL}reservas/?empresa=ZEO", {"tipo": "IVA"}, format="json").json()["id"]
    url = f"{URL}reservas/{reserva}/movimientos/?empresa=ZEO"
    assert (
        api_admin.post(url, {"tipo": "APARTADO", "fecha": "2026-02-01", "valor": "-5"}, format="json").status_code
        == 400
    )
    assert (
        api_admin.post(url, {"tipo": "APARTADO", "fecha": "2026-02-01", "valor": 1e30}, format="json").status_code
        == 400
    )
    # El pago de un impuesto no se registra como movimiento suelto (solo desde la obligación).
    r = api_admin.post(url, {"tipo": "PAGO_IMPUESTO", "fecha": "2026-02-01", "valor": "5"}, format="json")
    assert r.status_code == 400
    r = api_admin.post(url, {"tipo": "RETIRO", "fecha": "2026-02-01", "valor": "5"}, format="json")
    assert r.status_code == 400
    assert "apartado" in r.json()["valor"][0]


# --- API: lectura y flujo -----------------------------------------------------------------------------------------


def test_tablero_responde_las_tres_preguntas(api_admin, obligacion_zeo):
    documento(subtotal="1000000", fecha=datetime.date(2026, 2, 10))
    r = api_admin.get(f"{URL}tablero/?empresa=ZEO&desde=2026-01-01&hasta=2026-02-28")
    assert r.status_code == 200
    datos = r.json()
    assert set(datos["claves"]) >= {"debo", "reservado", "proximas", "diferencia"}
    assert datos["indicadores"]["iva_generado"]["valor"] == "190000.00"
    assert isinstance(datos["alertas"], list)


def test_perfil_se_completa_y_explica(api_admin):
    r = api_admin.put(
        f"{URL}perfil/?empresa=JB",
        {"numero_documento": "12345678", "responsable_ica": True, "municipio_ica": "Bogotá",
         "campos_por_validar": ["responsable_ica"]},
        format="json",
    )  # fmt: skip
    assert r.status_code == 200, r.json()
    datos = r.json()
    assert datos["empresa"]["numero_documento"] == "12345678"
    ica = next(o for o in datos["aplicables"] if o["impuesto"] == "ICA")
    assert ica["aplica"] == "por_validar"
    assert any("CIIU" in f for f in ica["falta"])
    assert api_admin.put(f"{URL}perfil/?empresa=JB", {"numero_documento": "12-3"}, format="json").status_code == 400


def test_declarar_y_pagar_por_api(api_admin, obligacion_zeo):
    r = api_admin.post(
        f"{URL}obligaciones/{obligacion_zeo.pk}/declarar/?empresa=ZEO",
        {"valor_declarado": "1000", "fecha_presentacion": "2026-03-05", "numero_formulario": "300",
         "pago": {"valor": "1000", "fecha": "2026-03-05"}},
        format="json",
    )  # fmt: skip
    assert r.status_code == 200, r.json()
    assert r.json()["estado"] == "PAGADA"
    assert r.json()["pagos"][0]["valor"] == "1000.00"


def test_calendario_historico_simulacion_y_reglas(api_admin, obligacion_zeo):
    assert api_admin.get(f"{URL}calendario/?empresa=ZEO&desde=2026-01-01&hasta=2026-12-31").status_code == 200
    h = api_admin.get(f"{URL}historico/?empresa=ZEO&desde=2026-01-01&hasta=2026-06-30&agrupacion=bimestre")
    assert h.status_code == 200 and len(h.json()["periodos"]) == 3
    s = api_admin.post(f"{URL}simulacion/?empresa=ZEO", {"escenario": "crecimiento", "horizonte": 12}, format="json")
    assert s.status_code == 200 and len(s.json()["meses"]) == 12
    reglas = api_admin.get(f"{URL}reglas/?empresa=ZEO&fecha=2026-06-01").json()["reglas"]
    assert any(r["codigo"] == "UVT" and r["estado"] == "VERIFICADA" for r in reglas)


def test_exportar_excel_con_origen(api_admin):
    doc = documento(subtotal="1000000", fecha=datetime.date(2026, 2, 10))
    r = api_admin.get(f"{URL}exportar/?empresa=ZEO&desde=2026-01-01&hasta=2026-02-28")
    assert r.status_code == 200
    assert r["Content-Disposition"].startswith('attachment; filename="control-tributario-ZEO')
    libro = load_workbook(io.BytesIO(r.content))
    assert {"Resumen", "IVA generado", "IVA descontable", "Retenciones a favor", "Reservas"} <= set(libro.sheetnames)
    valores = [c.value for fila in libro["IVA generado"].iter_rows() for c in fila]
    assert doc.numero in valores and Decimal("190000.00") in valores
