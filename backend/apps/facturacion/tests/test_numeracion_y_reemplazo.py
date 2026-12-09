"""B-2 (números repetidos solo en cuentas de cobro, con confirmación y antes del corte, D-37) y B-7 (anulada con su
reemplazo). Datos inventados."""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.core.models import Empresa
from apps.facturacion import services
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.tests.factories import ProyectoFactory
from apps.recaudos import services as recaudos

from .factories import documento

pytestmark = pytest.mark.django_db

FECHA = datetime.date(2026, 9, 1)
DOCUMENTOS = "/api/v1/documentos-cobro/"


def registrar(proyecto, numero, **extra):
    return services.registrar_documento(
        proyecto=proyecto, numero=numero, fecha_emision=extra.pop("fecha", FECHA), subtotal=Decimal("100000"),
        usuario=None, **extra,
    )  # fmt: skip


def jb():
    return ProyectoFactory(empresa=Empresa.objects.get(codigo="JB"))


# --- B-2 ----------------------------------------------------------------------------------------------------------


def test_factura_repetida_se_rechaza_siempre():
    documento(numero="500")
    with pytest.raises(services.ErrorFacturacion, match="Ya hay una factura ZEO500"):
        registrar(ProyectoFactory(), "500", confirmar_numero_repetido=True)


def test_la_base_sigue_impidiendo_facturas_repetidas():
    doc = documento(numero="501")
    with pytest.raises(IntegrityError), transaction.atomic():
        DocumentoCobro.objects.create(
            empresa=doc.empresa, proyecto=doc.proyecto, tipo=doc.tipo, numero=doc.numero, fecha_emision=FECHA,
            dias_pago=30, fecha_vencimiento=FECHA, subtotal=1, valor_iva=0, total=1,
        )  # fmt: skip


def test_cuenta_de_cobro_repetida_pide_confirmacion_y_con_ella_se_guarda():
    registrar(jb(), "1")
    with pytest.raises(services.NumeroRepetido, match="confirme"):
        registrar(jb(), "1")
    otra = registrar(jb(), "CC 001", confirmar_numero_repetido=True)
    assert otra.numero == "CC001"
    assert DocumentoCobro.objects.filter(numero="CC001").count() == 2


def test_desde_el_corte_una_cuenta_de_cobro_no_repite_numero(monkeypatch):
    monkeypatch.setattr(services, "FECHA_CORTE_NUMERACION", datetime.date(2027, 1, 1))
    registrar(jb(), "2")
    # Histórico (antes del corte): se permite con confirmación.
    registrar(jb(), "2", fecha=datetime.date(2026, 12, 31), confirmar_numero_repetido=True)
    with pytest.raises(services.ErrorFacturacion, match="lleva un número nuevo"):
        registrar(jb(), "2", fecha=datetime.date(2027, 1, 1), confirmar_numero_repetido=True)


def test_api_avisa_numero_repetido_con_codigo_y_acepta_la_confirmacion(api_admin):
    registrar(jb(), "3")
    datos = {"proyecto": jb().pk, "numero": "3", "fecha_emision": "2026-09-01", "subtotal": "50000"}
    r = api_admin.post(DOCUMENTOS, datos, format="json")
    assert r.status_code == 400 and r.data["codigo"] == "numero_repetido"
    r = api_admin.post(DOCUMENTOS, {**datos, "confirmar_numero_repetido": True}, format="json")
    assert r.status_code == 201, r.data


# --- B-7 ----------------------------------------------------------------------------------------------------------


def test_anular_con_su_reemplazo():
    vieja = documento(numero="116")
    nueva = documento(vieja.proyecto, numero="126")
    recaudos.anular_documento(vieja, None, reemplazado_por=nueva)
    vieja.refresh_from_db()
    assert vieja.estado == DocumentoCobro.Estado.ANULADO
    assert vieja.reemplazado_por == nueva
    assert list(nueva.reemplaza.all()) == [vieja]


def test_el_reemplazo_debe_ser_vigente_y_del_mismo_cliente():
    vieja = documento(numero="117")
    de_otro = documento(numero="127")  # otro proyecto, otro cliente
    with pytest.raises(recaudos.ErrorRecaudo, match="otro cliente"):
        recaudos.anular_documento(vieja, None, reemplazado_por=de_otro)
    with pytest.raises(recaudos.ErrorRecaudo, match="sí mismo"):
        recaudos.anular_documento(vieja, None, reemplazado_por=vieja)
    anulada = documento(vieja.proyecto, numero="128")
    recaudos.anular_documento(anulada, None)
    with pytest.raises(recaudos.ErrorRecaudo, match="está anulado"):
        recaudos.anular_documento(vieja, None, reemplazado_por=anulada)
    vieja.refresh_from_db()
    assert vieja.estado == DocumentoCobro.Estado.EMITIDO  # nada se guardó


def test_la_base_impide_reemplazo_en_un_documento_vigente():
    a, b = documento(numero="118"), documento(numero="129")
    a.reemplazado_por = b
    with pytest.raises(IntegrityError), transaction.atomic():
        a.save()


def test_api_anular_con_reemplazo(api_admin):
    vieja = documento(numero="119")
    nueva = documento(vieja.proyecto, numero="130")
    r = api_admin.post(f"/api/v1/cuentas-por-cobrar/{vieja.pk}/anular/", {"reemplazado_por": nueva.pk}, format="json")
    assert r.status_code == 200, r.data
    assert r.data["reemplazado_por"] == nueva.pk and r.data["reemplazado_por_numero"] == "ZEO130"
    # Sin cuerpo sigue funcionando como antes.
    otra = documento(numero="131")
    assert api_admin.post(f"/api/v1/cuentas-por-cobrar/{otra.pk}/anular/").status_code == 200
