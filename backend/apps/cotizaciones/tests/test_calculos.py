"""Cálculo de totales (E2-1). Regla de dinero: casos borde obligatorios (TESTING.md §2)."""

import datetime
from decimal import Decimal

import pytest

from apps.catalogos.services import ParametroNoEncontrado
from apps.core.models import Empresa
from apps.cotizaciones.services import LineaCalculo, calcular_totales, retenciones_sumadas

pytestmark = pytest.mark.django_db

FECHA = datetime.date(2026, 11, 2)
D = Decimal


def linea(cantidad="1", dias="1", dias_viaje="0", unitario="0", costo=None, fuente=""):
    return LineaCalculo(D(cantidad), D(dias), D(dias_viaje), D(unitario), None if costo is None else D(costo), fuente)


@pytest.fixture
def zeo():
    return Empresa.objects.get(codigo="ZEO")


@pytest.fixture
def jb():
    return Empresa.objects.get(codigo="JB")


def test_cotizacion_de_ejemplo_del_excel(zeo):
    """Caso de referencia de TESTING.md §2: subtotal 4.445.000 con 'sumar retenciones'."""
    t = calcular_totales(zeo, FECHA, True, [linea(unitario="4445000")])
    assert t.subtotal == D("4445000.00")
    assert t.valor_rte_fte == D("177800.00")
    assert t.valor_rte_ica == D("42938.70")
    assert t.total_antes_iva == D("4665738.70")
    assert t.valor_iva == D("886490.35")
    assert t.total == D("5552229.05")


def test_sin_sumar_retenciones(zeo):
    t = calcular_totales(zeo, FECHA, False, [linea(unitario="1000000")])
    assert (t.valor_rte_fte, t.valor_rte_ica) == (D("0"), D("0"))
    assert t.total_antes_iva == D("1000000")
    assert t.valor_iva == D("190000.00")
    assert t.total == D("1190000.00")


def test_jb_no_cobra_iva(jb):
    t = calcular_totales(jb, FECHA, True, [linea(unitario="4445000")])
    assert t.pct_iva == D("0")
    assert t.valor_iva == D("0")
    assert t.total == t.total_antes_iva == D("4665738.70")


def test_total_es_cantidad_por_valor(zeo):
    """T-27: cantidad × valor unitario. Caso de Andrés: 2 × 500.000 = 1.000.000 (no 10.000.000 con 10 días)."""
    t = calcular_totales(zeo, FECHA, False, [linea("2", "10", unitario="500000"), linea(unitario="150000")])
    assert t.totales_items == (D("1000000.00"), D("150000.00"))
    assert t.subtotal == D("1150000.00")


def test_dias_normales_no_cambian_el_valor(zeo):
    """Los días normales son informativos para el cliente (duración del trabajo); no multiplican (T-27)."""
    base = calcular_totales(zeo, FECHA, False, [linea(unitario="600000")])
    con_dias = calcular_totales(zeo, FECHA, False, [linea(dias="5", unitario="600000")])
    sin_dias = calcular_totales(zeo, FECHA, False, [linea(dias="0", unitario="600000")])
    assert base.subtotal == con_dias.subtotal == sin_dias.subtotal == D("600000.00")


def test_dia_de_viaje_se_cobra_al_50(zeo):
    """D-31 (respuesta del cliente a P-11): + cantidad × tarifa × 50 % × días de viaje."""
    t = calcular_totales(zeo, FECHA, False, [linea("2", dias="5", dias_viaje="2", unitario="600000")])
    # 2 × 600.000 = 1.200.000 · viaje: 1.200.000 × 50 % × 2 = 1.200.000 · total 2.400.000
    assert t.totales_items == (D("2400000.00"),)


def test_medio_dia_de_viaje_y_redondeo(zeo):
    # 1 × 333.333,33 × (1 + 0,5 × 0,5) = 416.666,6625 → 416.666,66
    t = calcular_totales(zeo, FECHA, False, [linea(dias_viaje="0.5", unitario="333333.33")])
    assert t.subtotal == D("416666.66")


def test_dia_de_viaje_no_cambia_el_costo_estimado(zeo):
    """El viaje del proveedor va dentro de su costo unitario (T-22); no se calcula aparte."""
    lineas = [linea(dias_viaje="1", unitario="100000", costo="40000", fuente="PROVEEDOR")]
    t = calcular_totales(zeo, FECHA, False, lineas)
    assert t.subtotal == D("150000.00")
    assert t.costo_estimado == D("40000.00")


def test_costo_es_cantidad_por_costo_unitario(zeo):
    t = calcular_totales(zeo, FECHA, False, [linea("3", "4", unitario="500000", costo="200000", fuente="PROVEEDOR")])
    assert t.costo_estimado == D("600000.00")
    assert t.margen_esperado == D("900000.00")


def test_cantidades_decimales_y_redondeo(zeo):
    # 1,5 × 333.333,33 × 1 = 499.999,995 → 500.000,00 (redondeo a centavo, mitad hacia arriba)
    t = calcular_totales(zeo, FECHA, False, [linea("1.5", unitario="333333.33")])
    assert t.subtotal == D("500000.00")


def test_sin_items_todo_en_cero(zeo):
    t = calcular_totales(zeo, FECHA, True, [])
    assert t.subtotal == t.total == D("0")


def test_retenciones_redondeadas_a_centavo():
    assert retenciones_sumadas(D("1001"), D("0.04"), D("0.00966")) == (D("40.04"), D("9.67"))


def test_costo_y_margen_esperado(zeo):
    """Propio no genera costo (D-07); proveedor con costo; proveedor sin costo queda como desconocido."""
    lineas = [
        linea(unitario="600000", costo="300000", fuente="PROVEEDOR"),
        linea(unitario="200000", fuente="PROPIO"),
        linea(unitario="100000", fuente="PROVEEDOR"),
    ]
    t = calcular_totales(zeo, FECHA, False, lineas)
    assert t.costos_items == (D("300000.00"), D("0"), None)
    assert t.costo_estimado == D("300000.00")
    assert t.margen_esperado == D("600000.00")
    assert t.items_sin_costo == 1


def test_sin_parametro_vigente_falla(zeo):
    with pytest.raises(ParametroNoEncontrado):
        calcular_totales(zeo, datetime.date(2020, 1, 1), False, [linea(unitario="1")])
