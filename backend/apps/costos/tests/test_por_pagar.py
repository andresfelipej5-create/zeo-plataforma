"""E4-3: vencimientos y cuentas por pagar por proveedor."""

import datetime
from decimal import Decimal

import pytest

from apps.costos import selectors, services
from apps.costos.models import CostoProyecto
from apps.terceros.models import Proveedor
from apps.terceros.tests.factories import ProveedorFactory

from .factories import CostoFactory

pytestmark = pytest.mark.django_db

D = Decimal
HOY = datetime.date(2026, 10, 15)


def test_vencimiento_con_y_sin_dias_de_credito():
    con = ProveedorFactory(condicion_pago=Proveedor.CondicionPago.DIAS_CREDITO, dias_credito=30)
    sin = ProveedorFactory(condicion_pago=Proveedor.CondicionPago.MENSUAL, dias_credito=None)
    assert selectors.fecha_vencimiento(datetime.date(2026, 9, 10), con) == datetime.date(2026, 10, 10)
    assert selectors.fecha_vencimiento(datetime.date(2026, 9, 10), sin) is None  # TODO(P-34)


@pytest.mark.parametrize(
    ("saldo", "vence", "esperado"),
    [
        ("0", datetime.date(2026, 1, 1), "PAGADO"),
        ("1", datetime.date(2026, 10, 14), "VENCIDO"),
        ("1", HOY, "POR_VENCER"),
        ("1", HOY + datetime.timedelta(days=selectors.DIAS_POR_VENCER), "POR_VENCER"),
        ("1", HOY + datetime.timedelta(days=selectors.DIAS_POR_VENCER + 1), "AL_DIA"),
        ("1", None, "SIN_FECHA"),
    ],
)
def test_estado_de_pago(saldo, vence, esperado):
    assert selectors.estado_pago(D(saldo), vence, HOY) == esperado


def test_cuentas_por_pagar_agrupa_por_proveedor_y_ordena_lo_vencido_primero():
    a = ProveedorFactory(nombre="A SIN APURO", condicion_pago="DIAS_CREDITO", dias_credito=60)
    b = ProveedorFactory(nombre="B VENCIDO", condicion_pago="DIAS_CREDITO", dias_credito=15)
    c = ProveedorFactory(nombre="C MENSUAL", dias_credito=None)
    CostoFactory(proveedor=a, valor=900000, fecha=datetime.date(2026, 10, 1))  # vence 30-nov
    CostoFactory(proveedor=b, valor=200000, fecha=datetime.date(2026, 9, 1))  # venció 16-sep
    pagado = CostoFactory(proveedor=b, valor=100000, fecha=datetime.date(2026, 9, 1))
    services.registrar_pago_proveedor(
        proveedor=b, fecha=HOY, aplicaciones=[{"costo": pagado, "valor": D("100000")}], usuario=None
    )
    CostoFactory(proveedor=c, valor=50000)
    CostoFactory(proveedor=c, valor=70000, activo=False)  # anulado: no cuenta

    r = selectors.cuentas_por_pagar(selectors.con_saldo(CostoProyecto.objects.all()), HOY)
    assert [p["proveedor_nombre"] for p in r["proveedores"]] == ["B VENCIDO", "A SIN APURO", "C MENSUAL"]
    b_fila = r["proveedores"][0]
    assert (b_fila["costos"], b_fila["saldo"], b_fila["vencido"]) == (1, D("200000.00"), D("200000.00"))
    assert r["saldo"] == D("1150000.00")
    assert r["vencido"] == D("200000.00")
    assert r["sin_fecha"] == D("50000.00")
    assert r["proveedores"][1]["proximo_vencimiento"] == datetime.date(2026, 11, 30)


def test_consolidado_de_un_proveedor_en_un_mes_coincide_con_la_suma():
    """Criterio de E4-3: el consolidado del periodo es la suma de sus costos."""
    prov = ProveedorFactory()
    for dia, valor in ((3, 100000), (15, 250000), (30, 50000)):
        CostoFactory(proveedor=prov, valor=valor, fecha=datetime.date(2026, 9, dia))
    CostoFactory(proveedor=prov, valor=999999, fecha=datetime.date(2026, 10, 1))  # otro mes
    CostoFactory(valor=777777, fecha=datetime.date(2026, 9, 10))  # otro proveedor
    qs = selectors.con_saldo(
        CostoProyecto.objects.filter(
            proveedor=prov, fecha__range=(datetime.date(2026, 9, 1), datetime.date(2026, 9, 30))
        )
    )
    assert selectors.resumen_costos(qs) == {
        "cantidad": 3,
        "valor": D("400000.00"),
        "pagado": D("0.00"),
        "saldo": D("400000.00"),
    }
