"""E6-1, E6-2: pagos de clientes aplicados a documentos, retenciones, saldos y anulación."""

import datetime
from decimal import Decimal

import pytest

from apps.catalogos.models import CuentaBancaria
from apps.facturacion.models import DocumentoCobro
from apps.facturacion.tests.factories import documento
from apps.proyectos.tests.factories import ProyectoFactory
from apps.recaudos import selectors, services
from apps.terceros.tests.factories import ClienteFactory

pytestmark = pytest.mark.django_db

RECAUDOS = "/api/v1/recaudos/"
CXC = "/api/v1/cuentas-por-cobrar/"
D = Decimal
FECHA = datetime.date(2026, 10, 1)


@pytest.fixture
def cuenta():
    return CuentaBancaria.objects.get(codigo="BC")


def pagar(doc, cuenta, **valores):
    return services.registrar_recaudo(
        cliente=doc.proyecto.cliente,
        fecha=FECHA,
        cuenta=cuenta,
        aplicaciones=[{"documento": doc, **{k: D(v) for k, v in valores.items()}}],
        usuario=None,
    )


def saldo(doc):
    return selectors.con_saldo(DocumentoCobro.objects.filter(pk=doc.pk)).get().saldo


def test_pago_completo_con_retenciones_deja_saldo_en_cero(cuenta):
    doc = documento(subtotal="1000000")  # total 1.190.000; retenciones esperadas 40.000 + 9.660
    sugerencia = selectors.sugerencia_de_pago(doc)
    assert sugerencia["valor_aplicado"] == D("1140340.00")
    assert (sugerencia["retencion_fuente"], sugerencia["retencion_ica"]) == (D("40000.00"), D("9660.00"))

    recaudo = pagar(doc, cuenta, valor_aplicado="1140340", retencion_fuente="40000", retencion_ica="9660")
    assert recaudo.valor_recibido == D("1140340.00")  # las retenciones no son dinero recibido
    assert saldo(doc) == 0
    fila = selectors.con_saldo(DocumentoCobro.objects.filter(pk=doc.pk)).get()
    assert (fila.recibido, fila.retenido) == (D("1140340.00"), D("49660.00"))


def test_pago_parcial_y_sugerencia_del_resto(cuenta):
    doc = documento(subtotal="1000000")
    pagar(doc, cuenta, valor_aplicado="500000", retencion_fuente="40000")
    assert saldo(doc) == D("650000.00")
    s = selectors.sugerencia_de_pago(doc)
    assert s["retencion_fuente"] == 0  # ya se retuvo
    assert s["retencion_ica"] == D("9660.00")
    assert s["valor_aplicado"] == D("640340.00")


def test_un_pago_cubre_varios_documentos(cuenta):
    cliente = ClienteFactory()
    a, b = documento(cliente=cliente, subtotal="100000"), documento(cliente=cliente, subtotal="200000")
    recaudo = services.registrar_recaudo(
        cliente=cliente,
        fecha=FECHA,
        cuenta=cuenta,
        aplicaciones=[
            {"documento": a, "valor_aplicado": D("119000")},
            {"documento": b, "valor_aplicado": D("100000")},
        ],
        usuario=None,
    )
    assert recaudo.valor_recibido == D("219000.00")
    assert (saldo(a), saldo(b)) == (0, D("138000.00"))


def test_no_se_paga_mas_del_saldo(cuenta):
    doc = documento(subtotal="100000")  # total 119.000
    with pytest.raises(services.ErrorRecaudo, match="le quedan"):
        pagar(doc, cuenta, valor_aplicado="119000", retencion_fuente="1")


def test_reglas_de_entrada(cuenta):
    doc = documento()
    otro = documento()
    with pytest.raises(services.ErrorRecaudo, match="otro cliente"):
        services.registrar_recaudo(
            cliente=doc.proyecto.cliente,
            fecha=FECHA,
            cuenta=cuenta,
            aplicaciones=[{"documento": otro, "valor_aplicado": D("1")}],
            usuario=None,
        )
    with pytest.raises(services.ErrorRecaudo, match="una sola vez"):
        services.registrar_recaudo(
            cliente=doc.proyecto.cliente,
            fecha=FECHA,
            cuenta=cuenta,
            aplicaciones=[{"documento": doc, "valor_aplicado": D("1")}, {"documento": doc, "valor_aplicado": D("1")}],
            usuario=None,
        )
    with pytest.raises(services.ErrorRecaudo, match="traer dinero"):
        pagar(doc, cuenta, retencion_fuente="1000")


def test_documentos_de_dos_empresas_no_van_en_un_pago(cuenta):
    cliente = ClienteFactory()
    zeo, jb = documento(cliente=cliente), documento(empresa="JB", cliente=cliente)
    with pytest.raises(services.ErrorRecaudo, match="una sola empresa"):
        services.registrar_recaudo(
            cliente=cliente,
            fecha=FECHA,
            cuenta=cuenta,
            aplicaciones=[{"documento": zeo, "valor_aplicado": D("1")}, {"documento": jb, "valor_aplicado": D("1")}],
            usuario=None,
        )


def test_anular_pago_devuelve_saldo_y_permite_anular_documento(cuenta):
    doc = documento(subtotal="100000")
    recaudo = pagar(doc, cuenta, valor_aplicado="119000")
    with pytest.raises(services.ErrorRecaudo, match="Anule primero el pago"):
        services.anular_documento(doc, None)
    services.anular_recaudo(recaudo, None)
    assert saldo(doc) == D("119000.00")
    with pytest.raises(services.ErrorRecaudo, match="ya estaba"):
        services.anular_recaudo(recaudo, None)
    assert services.anular_documento(doc, None).estado == DocumentoCobro.Estado.ANULADO
    with pytest.raises(services.ErrorRecaudo, match="anulado"):
        pagar(doc, cuenta, valor_aplicado="1")


# --- API ---------------------------------------------------------------------------------------------------------


def test_api_registrar_recaudo_y_detalle_del_documento(api_operacion, cuenta):
    doc = documento(subtotal="1000000")
    entrada = {
        "cliente": doc.proyecto.cliente_id,
        "fecha": "2026-10-01",
        "cuenta": cuenta.pk,
        "referencia": "TRF 123",
        "aplicaciones": [{"documento": doc.pk, "valor_aplicado": "600000", "retencion_fuente": "40000"}],
    }
    r = api_operacion.post(RECAUDOS, entrada, format="json")
    assert r.status_code == 201, r.content
    assert r.json()["valor_recibido"] == "600000.00"
    assert r.json()["aplicaciones"][0]["documento_numero"] == doc.numero

    r = api_operacion.get(f"{CXC}{doc.pk}/")
    datos = r.json()
    assert (datos["recibido"], datos["retenido"], datos["saldo"]) == ("600000.00", "40000.00", "550000.00")
    assert datos["pagos"][0]["referencia"] == "TRF 123"
    assert datos["sugerencia"]["retencion_ica"] == "9660.00"


def test_api_lista_con_saldo_y_estado(api_contabilidad, cuenta):
    hoy = datetime.date.today()
    vencido = documento(fecha=hoy - datetime.timedelta(days=60), dias_pago=30)
    pagado = documento(subtotal="100000")
    pagar(pagado, cuenta, valor_aplicado="119000")
    r = api_contabilidad.get(CXC, {"con_saldo": "true"})
    filas = r.json()["results"]
    assert [f["id"] for f in filas] == [vencido.pk]
    assert filas[0]["estado_pago"] == "VENCIDO"
    assert (filas[0]["dias"], filas[0]["rango"]) == (30, "1_30")


def test_api_saldo_insuficiente_responde_400(api_operacion, cuenta):
    doc = documento(subtotal="100")
    entrada = {
        "cliente": doc.proyecto.cliente_id,
        "fecha": "2026-10-01",
        "cuenta": cuenta.pk,
        "aplicaciones": [{"documento": doc.pk, "valor_aplicado": "999"}],
    }
    r = api_operacion.post(RECAUDOS, entrada, format="json")
    assert r.status_code == 400
    assert "le quedan" in r.json()["detail"]


def test_api_anular_solo_administrador(api_operacion, api_admin, cuenta):
    doc = documento(subtotal="100")
    recaudo = pagar(doc, cuenta, valor_aplicado="119")
    assert api_operacion.post(f"{RECAUDOS}{recaudo.pk}/anular/").status_code == 403
    assert api_operacion.post(f"{CXC}{doc.pk}/anular/").status_code == 403
    r = api_admin.post(f"{CXC}{doc.pk}/anular/")
    assert r.status_code == 400  # tiene pagos
    assert api_admin.post(f"{RECAUDOS}{recaudo.pk}/anular/").json()["activo"] is False
    r = api_admin.post(f"{CXC}{doc.pk}/anular/")
    assert r.status_code == 200
    assert r.json()["estado_pago"] == "ANULADO"


def test_api_contabilidad_solo_lee(api_contabilidad, cuenta):
    doc = documento(ProyectoFactory())
    assert api_contabilidad.get(RECAUDOS).status_code == 200
    entrada = {
        "cliente": doc.proyecto.cliente_id,
        "fecha": "2026-10-01",
        "cuenta": cuenta.pk,
        "aplicaciones": [{"documento": doc.pk, "valor_aplicado": "1"}],
    }
    assert api_contabilidad.post(RECAUDOS, entrada, format="json").status_code == 403
