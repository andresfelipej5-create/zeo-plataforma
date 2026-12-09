"""D-26: un documento de cobro puede cubrir varios trabajos del mismo cliente (factura mensual consolidada).

Lo facturado de cada trabajo sale del reparto, nunca del subtotal completo del documento.
"""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.catalogos.models import CuentaBancaria
from apps.core.models import Empresa
from apps.facturacion import services
from apps.facturacion.models import DocumentoCobroProyecto
from apps.proyectos.models import Proyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.recaudos import services as recaudos
from apps.reportes import selectors as reportes
from apps.terceros.tests.factories import ClienteFactory

from .factories import documento

pytestmark = pytest.mark.django_db

D = Decimal
DOCS = "/api/v1/documentos-cobro/"
FECHA = datetime.date(2026, 9, 1)


@pytest.fixture
def trabajos():
    """Tres trabajos inventados del mismo cliente y la misma empresa."""
    cliente = ClienteFactory(nombre="Cliente Mensual")
    zeo = Empresa.objects.get(codigo="ZEO")
    return [ProyectoFactory(cliente=cliente, empresa=zeo) for _ in range(3)]


def consolidado(trabajos, valores=("400000", "350000", "250000"), numero="119"):
    return services.registrar_documento(
        proyecto=trabajos[0],
        numero=numero,
        fecha_emision=FECHA,
        reparto=[(p, D(v)) for p, v in zip(trabajos, valores, strict=False)],
        dias_pago=30,
        usuario=None,
    )


def test_documento_de_un_solo_trabajo_queda_con_una_fila():
    doc = documento(subtotal="1000000")
    assert [(r.proyecto_id, r.valor) for r in doc.reparto.all()] == [(doc.proyecto_id, D("1000000.00"))]


def test_consolidado_suma_el_reparto_y_calcula_iva_sobre_el_total(trabajos):
    doc = consolidado(trabajos)
    assert doc.subtotal == D("1000000.00")
    assert doc.valor_iva == D("190000.00")
    assert doc.total == D("1190000.00")
    assert [(r.proyecto_id, r.valor) for r in doc.reparto.all()] == [
        (trabajos[0].pk, D("400000.00")),
        (trabajos[1].pk, D("350000.00")),
        (trabajos[2].pk, D("250000.00")),
    ]


def test_el_principal_queda_primero_aunque_venga_despues(trabajos):
    doc = services.registrar_documento(
        proyecto=trabajos[0],
        numero="7",
        fecha_emision=FECHA,
        reparto=[(trabajos[1], D("100")), (trabajos[0], D("200"))],
        usuario=None,
    )
    assert [r.proyecto_id for r in doc.reparto.all()][0] == trabajos[0].pk


@pytest.mark.parametrize(
    ("caso", "mensaje"),
    [
        ("otro_cliente", "otro cliente"),
        ("otra_empresa", "otra empresa"),
        ("cancelado", "cancelado"),
        ("repetido", "dos veces"),
        ("sin_principal", "principal"),
        ("valor_cero", "mayor que cero"),
    ],
)
def test_reparto_invalido(trabajos, caso, mensaje):
    principal, otro = trabajos[0], trabajos[1]
    reparto = [(principal, D("100")), (otro, D("100"))]
    if caso == "otro_cliente":
        reparto[1] = (ProyectoFactory(empresa=principal.empresa), D("100"))
    elif caso == "otra_empresa":
        reparto[1] = (ProyectoFactory(cliente=principal.cliente, empresa=Empresa.objects.get(codigo="JB")), D("1"))
    elif caso == "cancelado":
        otro.estado = Proyecto.Estado.CANCELADO
        otro.save()
    elif caso == "repetido":
        reparto[1] = (principal, D("50"))
    elif caso == "sin_principal":
        reparto = [(otro, D("100"))]
    elif caso == "valor_cero":
        reparto[1] = (otro, D("0"))
    with pytest.raises(services.ErrorFacturacion, match=mensaje):
        services.registrar_documento(proyecto=principal, numero="9", fecha_emision=FECHA, reparto=reparto, usuario=None)
    assert not DocumentoCobroProyecto.objects.exists()


def test_la_base_no_acepta_valor_cero_ni_proyecto_repetido(trabajos):
    doc = consolidado(trabajos)
    with pytest.raises(IntegrityError), transaction.atomic():
        DocumentoCobroProyecto.objects.create(documento=doc, proyecto=trabajos[0], valor=D("1"))
    with pytest.raises(IntegrityError), transaction.atomic():
        DocumentoCobroProyecto.objects.create(documento=doc, proyecto=ProyectoFactory(), valor=D("0"))


# --- API y filtros -------------------------------------------------------------------------------------------------


def test_api_registra_consolidado_y_lo_muestra_en_cada_trabajo(api_operacion, trabajos):
    entrada = {
        "proyecto": trabajos[0].pk,
        "numero": "zeo 119",
        "fecha_emision": "2026-09-01",
        "reparto": [
            {"proyecto": p.pk, "valor": v} for p, v in zip(trabajos, ["400000", "350000", "250000"], strict=True)
        ],
    }
    r = api_operacion.post(DOCS, entrada, format="json")
    assert r.status_code == 201, r.content
    datos = r.json()
    assert (datos["subtotal"], datos["total"]) == ("1000000.00", "1190000.00")
    assert [f["valor"] for f in datos["reparto"]] == ["400000.00", "350000.00", "250000.00"]
    # Aparece en la lista del trabajo principal y también en la de los otros trabajos.
    for p in trabajos:
        assert api_operacion.get(DOCS, {"proyecto": p.pk}).json()["count"] == 1


def test_api_sin_subtotal_ni_reparto(api_operacion, trabajos):
    r = api_operacion.post(
        DOCS, {"proyecto": trabajos[0].pk, "numero": "1", "fecha_emision": "2026-09-01"}, format="json"
    )
    assert r.status_code == 400
    assert "subtotal" in r.json()


def test_api_error_de_reparto_es_400(api_operacion, trabajos):
    ajeno = ProyectoFactory(empresa=trabajos[0].empresa)
    entrada = {
        "proyecto": trabajos[0].pk,
        "numero": "1",
        "fecha_emision": "2026-09-01",
        "reparto": [{"proyecto": trabajos[0].pk, "valor": "10"}, {"proyecto": ajeno.pk, "valor": "10"}],
    }
    r = api_operacion.post(DOCS, entrada, format="json")
    assert r.status_code == 400
    assert "otro cliente" in r.json()["detail"]


# --- Cartera: el saldo no se duplica y el flujo de un trabajo cuenta solo su parte ---------------------------------


def test_por_cobrar_del_trabajo_asociado_no_duplica_el_saldo(trabajos):
    hoy = timezone.localdate()
    doc = services.registrar_documento(
        proyecto=trabajos[0],
        numero="55",
        fecha_emision=hoy,
        reparto=[(trabajos[0], D("600000")), (trabajos[1], D("400000"))],
        usuario=None,
    )
    recaudos.registrar_recaudo(
        cliente=trabajos[0].cliente,
        fecha=hoy,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
        aplicaciones=[{"documento": doc, "valor_aplicado": D("190000")}],
        usuario=None,
    )
    for p in trabajos[:2]:
        items = reportes.por_cobrar({"proyecto": p.pk}, hoy)
        assert [(i["documento"], i["pagado"], i["saldo"]) for i in items] == [
            ("ZEO55", D("190000.00"), D("1000000.00"))
        ]
    assert reportes.por_cobrar({"proyecto": trabajos[2].pk}, hoy) == []


def test_flujo_de_un_trabajo_cuenta_solo_su_parte(trabajos):
    hoy = timezone.localdate()
    doc = services.registrar_documento(
        proyecto=trabajos[0],
        numero="56",
        fecha_emision=hoy,
        reparto=[(trabajos[0], D("600000")), (trabajos[1], D("400000"))],
        usuario=None,
    )
    recaudos.registrar_recaudo(
        cliente=trabajos[0].cliente,
        fecha=hoy,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
        aplicaciones=[{"documento": doc, "valor_aplicado": D("595000")}],
        usuario=None,
    )
    principal = reportes.flujo_mensual({"proyecto": trabajos[0].pk}, hoy)[-1]
    asociado = reportes.flujo_mensual({"proyecto": trabajos[1].pk}, hoy)[-1]
    todo = reportes.flujo_mensual({}, hoy)[-1]
    assert (principal["facturado"], asociado["facturado"]) == (D("714000.00"), D("476000.00"))
    assert (principal["recaudado"], asociado["recaudado"]) == (D("357000.00"), D("238000.00"))
    assert principal["facturado"] + asociado["facturado"] == todo["facturado"] == D("1190000.00")
    assert principal["recaudado"] + asociado["recaudado"] == todo["recaudado"] == D("595000.00")
