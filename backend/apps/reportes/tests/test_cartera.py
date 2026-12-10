"""E6-5: cartera (por cobrar, por pagar y consolidado), edades, ranking, flujo, alertas, filtros y permisos."""

import datetime
from decimal import Decimal

import pytest
from django.utils import timezone

from apps.catalogos.models import CuentaBancaria
from apps.costos import services as costos
from apps.costos.tests.factories import CostoFactory
from apps.facturacion.tests.factories import documento
from apps.recaudos import services as recaudos
from apps.reportes import selectors
from apps.terceros.tests.factories import ClienteFactory, ProveedorFactory

pytestmark = pytest.mark.django_db

D = Decimal
URL = "/api/v1/cartera/"


@pytest.fixture
def hoy():
    return timezone.localdate()


def hace(hoy, dias):
    return hoy - datetime.timedelta(days=dias)


def cobrar_pagado(doc, valor, fecha):
    return recaudos.registrar_recaudo(
        cliente=doc.proyecto.cliente,
        fecha=fecha,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
        aplicaciones=[{"documento": doc, "valor_aplicado": D(valor)}],
        usuario=None,
    )


@pytest.fixture
def escenario(hoy):
    """Dos clientes y dos proveedores (datos inventados)."""
    grande, chico = ClienteFactory(nombre="Cliente Grande"), ClienteFactory(nombre="Cliente Chico")
    d1 = documento(cliente=grande, subtotal="1000000", fecha=hace(hoy, 130), dias_pago=30)  # 100 días de mora
    d2 = documento(cliente=grande, subtotal="500000", fecha=hace(hoy, 40), dias_pago=30)  # 10 días de mora
    d3 = documento(cliente=chico, subtotal="200000", fecha=hace(hoy, 25), dias_pago=30)  # vence en 5 días
    d4 = documento(cliente=chico, subtotal="100000", fecha=hace(hoy, 5), dias_pago=30)  # pagado
    cobrar_pagado(d4, "119000", hoy)
    cobrar_pagado(d2, "95000", hoy)  # parcial: queda 500.000

    credito = ProveedorFactory(nombre="Estudio", condicion_pago="DIAS_CREDITO", dias_credito=15)
    mensual = ProveedorFactory(nombre="Asistente", dias_credito=None)
    c1 = CostoFactory(proveedor=credito, valor=300000, fecha=hace(hoy, 30))  # 15 días vencido
    c2 = CostoFactory(proveedor=mensual, valor=80000, fecha=hace(hoy, 3))  # sin fecha (P-34)
    CostoFactory(proveedor=credito, valor=999, activo=False)  # anulado: no cuenta
    costos.registrar_pago_proveedor(
        proveedor=credito, fecha=hoy, aplicaciones=[{"costo": c1, "valor": D("100000")}], usuario=None
    )
    return {"d1": d1, "d2": d2, "d3": d3, "d4": d4, "c1": c1, "c2": c2, "grande": grande, "credito": credito}


def test_por_cobrar_estados_y_rangos(escenario, hoy):
    items = {i["documento"]: i for i in selectors.por_cobrar({}, hoy)}
    d1, d2, d3 = (items[escenario[k].numero] for k in ("d1", "d2", "d3"))
    assert escenario["d4"].numero not in items  # pagado: no aparece en lo pendiente
    assert (d1["estado"], d1["dias"], d1["rango"]) == ("VENCIDO", 100, "MAS_90")
    assert (d2["estado"], d2["saldo"], d2["rango"]) == ("VENCIDO", D("500000.00"), "1_30")
    assert (d3["estado"], d3["dias"], d3["rango"]) == ("POR_VENCER", -5, "AL_DIA")


def test_por_pagar_y_sin_fecha(escenario, hoy):
    items = {i["id"]: i for i in selectors.por_pagar({}, hoy)}
    c1, c2 = items[escenario["c1"].pk], items[escenario["c2"].pk]
    assert len(items) == 2
    assert (c1["estado"], c1["saldo"], c1["dias"]) == ("VENCIDO", D("200000.00"), 15)
    assert (c2["estado"], c2["vencimiento"]) == ("SIN_FECHA", None)


def test_totales_edades_y_ranking(escenario, hoy):
    items = selectors.por_cobrar({}, hoy)
    t = selectors.totales(items)
    assert t["saldo"] == D("1190000") + D("500000") + D("238000")
    assert t["vencido"] == D("1690000.00")
    assert t["por_vencer"] == D("238000.00")
    assert (t["cantidad"], t["vencidos"], t["terceros"]) == (3, 2, 2)
    edades = {e["codigo"]: e["saldo"] for e in selectors.edades(items)}
    assert edades == {
        "AL_DIA": D("238000.00"),
        "1_30": D("500000.00"),
        "31_60": 0,
        "61_90": 0,
        "MAS_90": D("1190000.00"),
    }
    top = selectors.por_tercero(items, "valor")
    assert [g["nombre"] for g in top] == ["Cliente Grande", "Cliente Chico"]
    assert top[0]["dias_max"] == 100


def test_filtros_se_combinan(escenario, hoy):
    assert len(selectors.por_cobrar({"tercero": escenario["grande"].pk}, hoy)) == 2
    assert len(selectors.por_cobrar({"estado": "VENCIDO"}, hoy)) == 2
    assert len(selectors.por_cobrar({"rango": "MAS_90"}, hoy)) == 1
    assert len(selectors.por_cobrar({"estado": "PAGADO"}, hoy)) == 1
    assert len(selectors.por_cobrar({"desde": hace(hoy, 50), "estado": "VENCIDO"}, hoy)) == 1
    assert len(selectors.por_cobrar({"empresa": "JB"}, hoy)) == 0
    assert len(selectors.por_cobrar({"q": "chico"}, hoy)) == 1


def test_flujo_mensual_distingue_facturado_recaudado_costos_y_pagado(escenario, hoy):
    mes = selectors.flujo_mensual({}, hoy)[-1]
    assert mes["mes"] == hoy.replace(day=1)
    assert mes["recaudado"] == D("214000.00")  # 119.000 + 95.000 (dinero que entró, no lo facturado)
    assert mes["pagado"] == D("100000.00")
    assert len(selectors.flujo_mensual({}, hoy)) == 6


def test_alertas(escenario, hoy):
    avisos = selectors.alertas(selectors.por_cobrar({}, hoy), selectors.por_pagar({}, hoy), hoy)
    textos = [a["texto"] for a in avisos]
    assert "1 documento lleva más de 90 días sin pagarse" in textos
    assert "2 documentos vencidos por cobrar" in textos
    assert "1 pago vencido a proveedores" in textos
    assert "1 costo no tiene fecha de pago acordada" in textos


def test_saldo_corrido_ignora_anulados():
    movs = [
        {"valor": D("100"), "retenciones": D("10"), "activo": True},
        {"valor": D("50"), "retenciones": D("0"), "activo": False},
        {"valor": D("40"), "retenciones": D("0"), "activo": True},
    ]
    assert [m["saldo_despues"] for m in selectors.con_saldo_corrido(D("200"), movs)] == [D("90"), D("90"), D("50")]


# --- API ---------------------------------------------------------------------------------------------------------


def test_api_resumen(api_contabilidad, escenario):
    r = api_contabilidad.get(f"{URL}resumen/")
    assert r.status_code == 200, r.content
    datos = r.json()
    assert datos["cobrar"]["totales"]["saldo"] == "1928000.00"
    assert datos["pagar"]["totales"]["saldo"] == "280000.00"
    assert datos["neto"] == "1648000.00"
    assert len(datos["flujo"]) == 6
    assert datos["cobrar"]["top"][0]["nombre"] == "Cliente Grande"
    assert datos["alertas"]


def test_api_lados_y_orden(api_operacion, escenario):
    r = api_operacion.get(f"{URL}por-cobrar/", {"orden": "vencimiento"})
    numeros = [i["documento"] for i in r.json()["items"]]
    assert numeros[0] == escenario["d1"].numero
    r = api_operacion.get(f"{URL}por-pagar/", {"proveedor": escenario["credito"].pk})
    assert [i["id"] for i in r.json()["items"]] == [escenario["c1"].pk]


def test_api_filtro_invalido(api_operacion):
    assert api_operacion.get(f"{URL}por-cobrar/", {"estado": "RARO"}).status_code == 400
    assert api_operacion.get(f"{URL}por-cobrar/", {"empresa": "XYZ"}).status_code == 400


def test_api_movimientos(api_operacion, escenario):
    r = api_operacion.get(f"{URL}movimientos/", {"lado": "COBRAR", "id": escenario["d2"].pk})
    datos = r.json()
    assert datos["obligacion"]["saldo"] == "500000.00"
    assert [m["saldo_despues"] for m in datos["movimientos"]] == ["500000.00"]
    r = api_operacion.get(f"{URL}movimientos/", {"lado": "PAGAR", "id": escenario["c1"].pk})
    assert r.json()["movimientos"][0]["valor"] == "100000.00"
    assert api_operacion.get(f"{URL}movimientos/", {"lado": "X"}).status_code == 400


def test_api_permisos(api, crear_usuario):
    from rest_framework.test import APIClient

    assert api.get(f"{URL}resumen/").status_code in (401, 403)
    sin_rol = APIClient()
    sin_rol.force_authenticate(crear_usuario("nadie"))
    assert sin_rol.get(f"{URL}resumen/").status_code == 403
    assert sin_rol.get(f"{URL}por-pagar/").status_code == 403
