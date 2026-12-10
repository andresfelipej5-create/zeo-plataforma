import datetime
from decimal import Decimal

import pytest

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import ParametroNoEncontrado, parametro_vigente

pytestmark = pytest.mark.django_db


@pytest.fixture
def iva_2027():
    """Cambio de tarifa INVENTADO solo para probar las vigencias."""
    ParametroTributario.objects.filter(codigo="IVA", vigente_desde=datetime.date(2026, 1, 1)).update(
        vigente_hasta=datetime.date(2026, 12, 31)
    )
    return ParametroTributario.objects.create(
        codigo="IVA", porcentaje=Decimal("0.20"), vigente_desde=datetime.date(2027, 1, 1)
    )


def test_parametro_vigente_segun_la_fecha(iva_2027):
    assert parametro_vigente("IVA", datetime.date(2026, 6, 1)).porcentaje == Decimal("0.19")
    assert parametro_vigente("IVA", datetime.date(2026, 12, 31)).porcentaje == Decimal("0.19")
    assert parametro_vigente("IVA", datetime.date(2027, 1, 1)).porcentaje == Decimal("0.20")


def test_parametro_sin_vigencia_falla():
    with pytest.raises(ParametroNoEncontrado):
        parametro_vigente("IVA", datetime.date(2020, 1, 1))


def test_api_parametros_vigentes(api_contabilidad, iva_2027):
    r = api_contabilidad.get("/api/v1/parametros-tributarios/vigentes/", {"fecha": "2027-02-01"})
    assert r.status_code == 200
    porcentajes = {p["codigo"]: p["porcentaje"] for p in r.json()}
    assert porcentajes == {
        "IVA": "0.20000",
        "RTE_FTE": "0.04000",
        "RTE_ICA": "0.00966",
        "RF_SERV_D": "0.04000",
        "RF_SERV_ND": "0.06000",
    }


def test_parametros_de_2025_d38_sin_tocar_los_de_2026():
    """D-38: tarifas de 2025 para el saldo inicial; las de 2026 siguen siendo las mismas filas."""
    fecha = datetime.date(2025, 7, 1)
    assert parametro_vigente("IVA", fecha).porcentaje == Decimal("0.19")
    assert parametro_vigente("RTE_FTE", fecha).porcentaje == Decimal("0.04")
    assert parametro_vigente("RTE_ICA", fecha).porcentaje == Decimal("0.00966")
    assert parametro_vigente("IVA", datetime.date(2026, 1, 1)).vigente_desde == datetime.date(2026, 1, 1)
    with pytest.raises(ParametroNoEncontrado):
        parametro_vigente("IVA", datetime.date(2024, 12, 31))


def test_retencion_a_proveedores_d39():
    fecha = datetime.date(2026, 3, 1)
    assert parametro_vigente("RF_SERV_D", fecha).porcentaje == Decimal("0.04")
    assert parametro_vigente("RF_SERV_ND", fecha).porcentaje == Decimal("0.06")
    assert parametro_vigente("RF_SERV_ND", fecha).base_minima is None  # sin confirmar (P-80)


def test_api_parametros_fecha_invalida(api_contabilidad):
    r = api_contabilidad.get("/api/v1/parametros-tributarios/vigentes/", {"fecha": "ayer"})
    assert r.status_code == 400


def test_api_catalogos_lectura(api_operacion):
    categorias = api_operacion.get("/api/v1/categorias/", {"activo": "true"}).json()
    assert categorias[0]["codigo"] == "TRANSP"  # ordenadas por 'orden'
    cuentas = {c["codigo"] for c in api_operacion.get("/api/v1/cuentas/").json()}
    assert cuentas == {"BC", "RAPPI"}


def test_api_catalogos_son_solo_lectura(api_admin):
    assert api_admin.post("/api/v1/categorias/", {"codigo": "X", "nombre": "X"}, format="json").status_code == 405


def test_api_catalogos_exige_sesion(api):
    assert api.get("/api/v1/categorias/").status_code == 403
