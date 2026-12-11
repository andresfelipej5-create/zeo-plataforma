"""B-3: medio del recaudo (banco, efectivo, canje), cuenta opcional y cobros de trabajos sin documento (D-12, T-48).
Datos inventados."""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.catalogos.models import CuentaBancaria
from apps.facturacion.tests.factories import documento
from apps.proyectos.models import Proyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.recaudos import selectors, services
from apps.recaudos.models import Recaudo, RecaudoAplicacion
from apps.reportes import selectors as cartera

pytestmark = pytest.mark.django_db

D = Decimal
FECHA = datetime.date(2026, 10, 1)
EFECTIVO, CANJE = Recaudo.Medio.EFECTIVO, Recaudo.Medio.CANJE


@pytest.fixture
def cuenta():
    return CuentaBancaria.objects.get(codigo="BC")


def cobrar_trabajo(trabajo, valor, *, medio=EFECTIVO, **extra):
    return services.registrar_recaudo(
        cliente=trabajo.cliente,
        fecha=FECHA,
        medio=medio,
        aplicaciones=[{"proyecto": trabajo, "valor_aplicado": D(valor), **extra}],
        usuario=None,
    )


def test_banco_exige_cuenta_salvo_en_la_migracion():
    doc = documento(subtotal="100000")
    aplicaciones = [{"documento": doc, "valor_aplicado": D("119000")}]
    with pytest.raises(services.ErrorRecaudo, match="Elija la cuenta"):
        services.registrar_recaudo(cliente=doc.proyecto.cliente, fecha=FECHA, aplicaciones=aplicaciones, usuario=None)
    recaudo = services.registrar_recaudo(
        cliente=doc.proyecto.cliente, fecha=FECHA, aplicaciones=aplicaciones, usuario=None, exigir_cuenta=False,
        origen_importacion="libro|INGRESOS|12",
    )  # fmt: skip
    assert recaudo.cuenta is None and recaudo.medio == Recaudo.Medio.BANCO
    assert recaudo.origen_importacion == "libro|INGRESOS|12"


def test_efectivo_a_un_documento_sin_cuenta():
    doc = documento(subtotal="100000")
    recaudo = services.registrar_recaudo(
        cliente=doc.proyecto.cliente, fecha=FECHA, medio=EFECTIVO, usuario=None,
        aplicaciones=[{"documento": doc, "valor_aplicado": D("119000")}],
    )  # fmt: skip
    assert recaudo.cuenta is None
    assert selectors.con_saldo(type(doc).objects.filter(pk=doc.pk)).get().saldo == 0


def test_trabajo_sin_documento_cobrado_en_efectivo_por_partes():
    trabajo = ProyectoFactory(valor_neto=D("300000"))
    cobrar_trabajo(trabajo, "100000")
    assert selectors.cobrado_directo_de(trabajo) == D("100000.00")
    cobrar_trabajo(trabajo, "200000")
    with pytest.raises(services.ErrorRecaudo, match=r"le quedan \$ ?0"):
        cobrar_trabajo(trabajo, "1")


def test_un_cobro_anulado_devuelve_lo_por_cobrar_del_trabajo():
    trabajo = ProyectoFactory(valor_neto=D("300000"))
    recaudo = cobrar_trabajo(trabajo, "300000")
    services.anular_recaudo(recaudo, None)
    assert selectors.cobrado_directo_de(trabajo) == 0
    cobrar_trabajo(trabajo, "300000")


def test_trabajo_con_documento_no_recibe_cobro_directo():
    doc = documento(subtotal="100000")
    with pytest.raises(services.ErrorRecaudo, match="aplique el pago a ese documento"):
        cobrar_trabajo(doc.proyecto, "1000")


def test_cobro_sin_documento_no_lleva_retenciones():
    trabajo = ProyectoFactory()
    with pytest.raises(services.ErrorRecaudo, match="no lleva retenciones"):
        cobrar_trabajo(trabajo, "1000", retencion_fuente=D("40"))


def test_trabajo_de_otro_cliente_o_cancelado():
    trabajo = ProyectoFactory()
    otro = ProyectoFactory()
    with pytest.raises(services.ErrorRecaudo, match="otro cliente"):
        services.registrar_recaudo(
            cliente=trabajo.cliente, fecha=FECHA, medio=EFECTIVO, usuario=None,
            aplicaciones=[{"proyecto": otro, "valor_aplicado": D("1000")}],
        )  # fmt: skip
    trabajo.estado = Proyecto.Estado.CANCELADO
    trabajo.save()
    with pytest.raises(services.ErrorRecaudo, match="cancelado"):
        cobrar_trabajo(trabajo, "1000")


def test_cada_parte_va_a_documento_o_a_trabajo():
    doc = documento(subtotal="100000")
    with pytest.raises(services.ErrorRecaudo, match="uno de los dos"):
        services.registrar_recaudo(
            cliente=doc.proyecto.cliente, fecha=FECHA, medio=EFECTIVO, usuario=None,
            aplicaciones=[{"documento": doc, "proyecto": doc.proyecto, "valor_aplicado": D("1000")}],
        )  # fmt: skip


def test_la_base_exige_documento_o_trabajo():
    trabajo = ProyectoFactory()
    recaudo = cobrar_trabajo(trabajo, "1000")
    with pytest.raises(IntegrityError), transaction.atomic():
        RecaudoAplicacion.objects.create(recaudo=recaudo, valor_aplicado=1)


def test_un_pago_mezcla_documento_y_trabajo_sin_documento_del_mismo_cliente(cuenta):
    doc = documento(subtotal="100000")
    trabajo = ProyectoFactory(cliente=doc.proyecto.cliente, valor_neto=D("50000"))
    recaudo = services.registrar_recaudo(
        cliente=doc.proyecto.cliente, fecha=FECHA, cuenta=cuenta, usuario=None,
        aplicaciones=[
            {"documento": doc, "valor_aplicado": D("119000")},
            {"proyecto": trabajo, "valor_aplicado": D("50000")},
        ],
    )  # fmt: skip
    assert recaudo.valor_recibido == D("169000.00")


def test_flujo_cuenta_el_efectivo_pero_no_el_canje():
    hoy = datetime.date(2026, 10, 20)
    efectivo = ProyectoFactory(valor_neto=D("100000"))
    canje = ProyectoFactory(valor_neto=D("70000"))
    cobrar_trabajo(efectivo, "100000")
    cobrar_trabajo(canje, "70000", medio=CANJE)
    octubre = {f["mes"]: f for f in cartera.flujo_mensual({}, hoy)}[datetime.date(2026, 10, 1)]
    assert octubre["recaudado"] == D("100000.00")
    del_trabajo = cartera.flujo_mensual({"proyecto": efectivo.pk}, hoy)
    assert del_trabajo[-1]["recaudado"] == D("100000.00")


def test_api_registra_cobro_sin_documento_y_filtra_por_trabajo(api_admin):
    trabajo = ProyectoFactory(valor_neto=D("80000"))
    r = api_admin.post(
        "/api/v1/recaudos/",
        {
            "cliente": trabajo.cliente_id,
            "fecha": "2026-10-01",
            "medio": "EFECTIVO",
            "aplicaciones": [{"proyecto": trabajo.pk, "valor_aplicado": "80000"}],
        },
        format="json",
    )
    assert r.status_code == 201, r.data
    assert r.data["medio"] == "EFECTIVO" and r.data["cuenta_nombre"] == ""
    assert r.data["aplicaciones"][0]["proyecto_referencia"] == trabajo.referencia
    lista = api_admin.get(f"/api/v1/recaudos/?proyecto={trabajo.pk}").data
    assert [p["id"] for p in lista["results"]] == [r.data["id"]]


def test_api_banco_sin_cuenta_falla(api_admin):
    doc = documento(subtotal="100000")
    r = api_admin.post(
        "/api/v1/recaudos/",
        {
            "cliente": doc.proyecto.cliente_id,
            "fecha": "2026-10-01",
            "aplicaciones": [{"documento": doc.pk, "valor_aplicado": "119000"}],
        },
        format="json",
    )
    assert r.status_code == 400 and "cuenta" in r.data["detail"]


def test_trabajos_que_se_pueden_cobrar_sin_documento(api_operacion):
    trabajo = ProyectoFactory(valor_neto=D("300000"), mes=8)
    cliente = trabajo.cliente
    otro = ProyectoFactory(cliente=cliente, valor_neto=D("500000"), mes=9)
    ProyectoFactory(cliente=cliente, valor_neto=D("100000"), estado=Proyecto.Estado.CANCELADO)
    pagado = ProyectoFactory(cliente=cliente, valor_neto=D("50000"))
    cobrar_trabajo(pagado, "50000")
    documento(proyecto=ProyectoFactory(cliente=cliente), subtotal="100000")  # facturado: va por su documento
    cobrar_trabajo(trabajo, "100000")

    filas = selectors.trabajos_sin_documento(cliente.pk)
    assert [(f["id"], f["saldo"]) for f in filas] == [(trabajo.pk, D("200000.00")), (otro.pk, D("500000.00"))]
    assert selectors.trabajos_sin_documento(cliente.pk, "JB") == []

    r = api_operacion.get("/api/v1/cuentas-por-cobrar/trabajos-sin-documento/", {"cliente": cliente.pk})
    assert r.status_code == 200
    assert r.json()[0]["cobrado"] == "100000.00"
    assert api_operacion.get("/api/v1/cuentas-por-cobrar/trabajos-sin-documento/").status_code == 400
