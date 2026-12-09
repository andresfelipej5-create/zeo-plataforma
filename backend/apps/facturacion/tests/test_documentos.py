"""E5-1, E5-2: registrar facturas (ZËO) y cuentas de cobro (JB). Valores calculados por el sistema."""

import datetime
from decimal import Decimal

import pytest

from apps.core.models import Empresa
from apps.facturacion import services
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.models import Proyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.tests.factories import ClienteFactory

from .factories import documento

pytestmark = pytest.mark.django_db

DOCS = "/api/v1/documentos-cobro/"


@pytest.mark.parametrize(
    ("texto", "tipo", "esperado"),
    [
        ("zeo 124", "FACTURA", "ZEO124"),
        ("124", "FACTURA", "ZEO124"),
        ("ZEO-89", "FACTURA", "ZEO89"),
        ("5", "CUENTA_COBRO", "CC005"),
        ("cc-5", "CUENTA_COBRO", "CC005"),
        ("CC1234", "CUENTA_COBRO", "CC1234"),
    ],
)
def test_normalizar_numero(texto, tipo, esperado):
    assert services.normalizar_numero(texto, tipo) == esperado


def test_numero_vacio():
    with pytest.raises(services.ErrorFacturacion):
        services.normalizar_numero("  ", "FACTURA")


def test_factura_zeo_lleva_iva_y_retenciones_esperadas():
    doc = documento(subtotal="1000000", fecha=datetime.date(2026, 9, 1), dias_pago=45)
    assert doc.tipo == DocumentoCobro.Tipo.FACTURA
    assert doc.valor_iva == Decimal("190000.00")
    assert doc.total == Decimal("1190000.00")
    assert doc.rte_fte_esperada == Decimal("40000.00")
    assert doc.rte_ica_esperada == Decimal("9660.00")
    assert doc.fecha_vencimiento == datetime.date(2026, 10, 16)


def test_cuenta_de_cobro_jb_sin_iva():
    doc = documento(empresa="JB", subtotal="800000", numero="7")
    assert doc.tipo == DocumentoCobro.Tipo.CUENTA_COBRO
    assert doc.numero == "CC007"
    assert doc.valor_iva == 0
    assert doc.total == Decimal("800000.00")


def test_plazo_del_cliente_y_por_defecto():
    con_plazo = ProyectoFactory(cliente=ClienteFactory(dias_pago=60))
    doc = services.registrar_documento(
        proyecto=con_plazo, numero="1", fecha_emision=datetime.date(2026, 9, 1), subtotal=Decimal("10"), usuario=None
    )
    assert doc.dias_pago == 60
    sin_plazo = ProyectoFactory(cliente=ClienteFactory(dias_pago=None))
    doc = services.registrar_documento(
        proyecto=sin_plazo, numero="2", fecha_emision=datetime.date(2026, 9, 1), subtotal=Decimal("10"), usuario=None
    )
    assert doc.dias_pago == services.DIAS_PAGO_POR_DEFECTO


def test_numero_repetido_en_la_misma_empresa():
    documento(numero="ZEO124")
    with pytest.raises(services.ErrorFacturacion, match="ZEO124"):
        documento(numero="zeo 124")


def test_mismo_numero_en_otra_empresa_si_se_permite():
    documento(empresa="ZEO", numero="5")
    assert documento(empresa="JB", numero="5").numero == "CC005"


def test_proyecto_cancelado_no_se_factura():
    proyecto = ProyectoFactory(estado=Proyecto.Estado.CANCELADO)
    with pytest.raises(services.ErrorFacturacion, match="cancelado"):
        documento(proyecto)


def test_anular_sin_pagos_y_con_pagos():
    doc = documento()
    with pytest.raises(services.ErrorFacturacion, match="pagos"):
        services.anular_documento(doc, None, tiene_pagos=True)
    assert services.anular_documento(doc, None, tiene_pagos=False).estado == DocumentoCobro.Estado.ANULADO
    with pytest.raises(services.ErrorFacturacion, match="ya estaba"):
        services.anular_documento(doc, None, tiene_pagos=False)


# --- API ---------------------------------------------------------------------------------------------------------


def test_api_registrar_y_calcular(api_operacion):
    proyecto = ProyectoFactory(cliente=ClienteFactory(dias_pago=None))
    entrada = {"proyecto": proyecto.pk, "fecha_emision": "2026-09-01", "subtotal": "2000000"}
    r = api_operacion.post(f"{DOCS}calcular/", entrada, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["total"] == "2380000.00"
    assert r.json()["plazo_por_defecto"] is True
    assert DocumentoCobro.objects.count() == 0  # calcular no guarda

    r = api_operacion.post(DOCS, {**entrada, "numero": "zeo 200"}, format="json")
    assert r.status_code == 201, r.content
    assert (r.json()["numero"], r.json()["total"]) == ("ZEO200", "2380000.00")
    r = api_operacion.post(DOCS, {**entrada, "numero": "200"}, format="json")
    assert r.status_code == 400
    assert "ZEO200" in r.json()["detail"]


def test_api_filtros(api_contabilidad):
    jb = Empresa.objects.get(codigo="JB")
    documento(numero="1")
    documento(ProyectoFactory(empresa=jb), numero="1")
    assert api_contabilidad.get(DOCS).json()["count"] == 2
    assert api_contabilidad.get(DOCS, {"empresa": "JB"}).json()["count"] == 1
    assert api_contabilidad.get(DOCS, {"q": "cc001"}).json()["count"] == 1


def test_permisos(api_contabilidad, api):
    proyecto = ProyectoFactory()
    entrada = {"proyecto": proyecto.pk, "fecha_emision": "2026-09-01", "subtotal": "10", "numero": "1"}
    assert api_contabilidad.post(DOCS, entrada, format="json").status_code == 403
    assert api.get(DOCS).status_code in (401, 403)
