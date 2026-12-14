"""E10-4: Cartera con egresos (T-58). Las facturas de proveedores de Egresos suman en «Por pagar» y lo que salió por
egresos suma en el flujo. Datos inventados (CLAUDE.md §6)."""

import datetime
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.core.models import Empresa
from apps.costos.tests.factories import CostoFactory
from apps.egresos import services as egresos
from apps.egresos.models import CategoriaEgreso, FacturaEgreso
from apps.egresos.tests.factories import EgresoFactory
from apps.proyectos.tests.factories import ProyectoFactory
from apps.reportes import selectors
from apps.terceros.tests.factories import ProveedorFactory

pytestmark = pytest.mark.django_db

D = Decimal
URL = "/api/v1/cartera/"


@pytest.fixture
def hoy():
    return timezone.localdate()


@pytest.fixture
def factura(hoy):
    return FacturaEgreso.objects.create(
        empresa=Empresa.objects.get(codigo="ZEO"),
        proveedor=ProveedorFactory(nombre="Software Inventado"),
        categoria=CategoriaEgreso.objects.get(codigo="SERVICIOS"),
        numero="FS1",
        fecha_emision=hoy - datetime.timedelta(days=40),
        fecha_vencimiento=hoy - datetime.timedelta(days=10),  # vencida
        subtotal=1000000,
        iva=190000,
        total=1190000,
        concepto="Licencia anual",
    )


def test_por_pagar_suma_las_facturas_de_egresos(factura, hoy):
    CostoFactory(valor=300000, fecha=hoy)
    items = selectors.por_pagar({}, hoy)
    origenes = sorted(i["origen"] for i in items)
    assert origenes == ["COSTO", "EGRESO"]
    f = next(i for i in items if i["origen"] == "EGRESO")
    assert (f["documento"], f["saldo"], f["estado"], f["proyecto"]) == ("FS1", D("1190000.00"), "VENCIDO", None)
    totales = selectors.totales(items)
    assert totales["saldo"] == D("1490000.00")
    assert totales["vencido"] == D("1190000.00")
    # Con un trabajo elegido no aparecen (no son de un trabajo); sin permiso tampoco.
    proyecto = ProyectoFactory()
    assert all(i["origen"] == "COSTO" for i in selectors.por_pagar({"proyecto": proyecto.pk}, hoy))
    assert all(i["origen"] == "COSTO" for i in selectors.por_pagar({}, hoy, con_egresos=False))


def test_un_pago_con_retencion_baja_el_saldo_en_cartera(factura, hoy, admin_user):
    egresos.guardar_egreso(
        datos={
            "factura": factura,
            "fecha": hoy,
            "concepto": "Pago FS1",
            "valor": D("1150000"),
            "retencion": D("40000"),
        },
        usuario=admin_user,
    )
    pendientes = [i for i in selectors.por_pagar({}, hoy) if i["origen"] == "EGRESO"]
    assert pendientes == []  # pagada: sale de lo pendiente
    pagadas = selectors.por_pagar({"estado": "PAGADO"}, hoy)
    assert [(i["documento"], i["pagado"]) for i in pagadas] == [("FS1", D("1190000.00"))]
    movs = selectors.con_saldo_corrido(factura.total, selectors.movimientos_factura_egreso(factura))
    assert [(m["valor"], m["retenciones"], m["saldo_despues"]) for m in movs] == [
        (D("1150000.00"), D("40000.00"), D("0.00"))
    ]


def test_flujo_suma_lo_que_salio_por_egresos(hoy):
    EgresoFactory(fecha=hoy, valor=250000)
    EgresoFactory(fecha=hoy, valor=50000, activo=False)  # anulado: no cuenta
    mes = selectors.flujo_mensual({}, hoy)[-1]
    assert mes["egresos"] == D("250000.00")
    assert selectors.flujo_mensual({}, hoy, con_egresos=False)[-1]["egresos"] == 0
    assert selectors.flujo_mensual({"proyecto": ProyectoFactory().pk}, hoy)[-1]["egresos"] == 0


def test_api_resumen_y_movimientos(api_admin, api_contabilidad, factura):
    r = api_admin.get(f"{URL}resumen/")
    assert r.status_code == 200
    assert r.json()["pagar"]["totales"]["saldo"] == "1190000.00"
    assert "egresos" in r.json()["flujo"][-1]

    lado = api_admin.get(f"{URL}por-pagar/").json()
    assert [(i["origen"], i["documento"]) for i in lado["items"]] == [("EGRESO", "FS1")]

    m = api_admin.get(f"{URL}movimientos/", {"lado": "PAGAR", "origen": "EGRESO", "id": factura.pk})
    assert m.status_code == 200
    assert m.json()["obligacion"]["documento"] == "FS1"
    # Contabilidad consulta: también ve la factura.
    assert (
        api_contabilidad.get(f"{URL}movimientos/", {"lado": "PAGAR", "origen": "EGRESO", "id": factura.pk}).status_code
        == 200
    )
