"""E3-1: aprobar una cotización crea su proyecto con desglose por concepto (misma transacción)."""

from decimal import Decimal

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.cotizaciones.models import Cotizacion
from apps.proyectos.models import Proyecto
from apps.proyectos.services import repartir
from apps.terceros.tests.factories import ClienteFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/cotizaciones/"
D = Decimal


def categoria(codigo):
    return CategoriaConcepto.objects.get(codigo=codigo)


def crear_cotizacion(api, items, **extra):
    cliente = extra.pop("cliente", None) or ClienteFactory(nombre="AGENCIA RIO")
    cuerpo = {
        "empresa": "ZEO",
        "fecha": "2026-09-01",
        "cliente": cliente.pk,
        "referencia": "MARCA RIO",
        "trabajo": "Fotos set estudio",
        "items": items,
        **extra,
    }
    r = api.post(URL, cuerpo, format="json")
    assert r.status_code == 201, r.content
    return r.json()


def item(cat, valor, cantidad="1"):
    return {
        "categoria": categoria(cat).pk,
        "descripcion": cat,
        "cantidad": cantidad,
        "dias": "1",
        "valor_unitario": valor,
    }


def test_aprobar_crea_proyecto_con_desglose(api_operacion):
    cot = crear_cotizacion(
        api_operacion, [item("ASIST", "500000", "2"), item("EQPO", "300000"), item("ASIST", "100000")]
    )
    r = api_operacion.post(f"{URL}{cot['id']}/aprobar/", {"fecha_inicio": "2026-09-15"}, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["proyecto"] is not None

    proyecto = Proyecto.objects.get(cotizacion_id=cot["id"])
    assert proyecto.empresa.codigo == "ZEO"
    assert proyecto.cliente.nombre == "AGENCIA RIO"
    assert proyecto.referencia == "MARCA RIO"
    assert proyecto.descripcion == "Fotos set estudio"
    assert proyecto.valor_neto == D("1400000.00")  # total antes de IVA (sin retenciones = subtotal)
    assert (proyecto.anio, proyecto.mes) == (2026, 9)
    assert str(proyecto.fecha_inicio) == "2026-09-15"
    desglose = {d.categoria.codigo: d.valor for d in proyecto.desglose.all()}
    assert desglose == {"ASIST": D("1100000.00"), "EQPO": D("300000.00")}
    assert sum(desglose.values()) == proyecto.valor_neto


def test_con_retenciones_el_desglose_suma_el_valor_neto(api_operacion):
    """TODO(P-08): la diferencia de retenciones se reparte en proporción; el desglose suma el valor neto exacto."""
    cot = crear_cotizacion(
        api_operacion,
        [item("ASIST", "333333"), item("EQPO", "333333"), item("TRANSP", "333334")],
        sumar_retenciones=True,
    )
    api_operacion.post(f"{URL}{cot['id']}/aprobar/", format="json")
    proyecto = Proyecto.objects.get(cotizacion_id=cot["id"])
    assert proyecto.valor_neto == D(cot["total_antes_iva"]) == D("1049660.00")
    assert sum(d.valor for d in proyecto.desglose.all()) == proyecto.valor_neto


def test_aprobar_dos_veces_falla_y_no_duplica(api_operacion):
    cot = crear_cotizacion(api_operacion, [item("ASIST", "100000")])
    assert api_operacion.post(f"{URL}{cot['id']}/aprobar/").status_code == 200
    assert api_operacion.post(f"{URL}{cot['id']}/aprobar/").status_code == 400
    assert Proyecto.objects.filter(cotizacion_id=cot["id"]).count() == 1


def test_sin_fecha_de_inicio_toma_el_mes_de_aprobacion(api_operacion):
    cot = crear_cotizacion(api_operacion, [item("ASIST", "100000")])
    api_operacion.post(f"{URL}{cot['id']}/aprobar/")
    proyecto = Proyecto.objects.get(cotizacion_id=cot["id"])
    aprobada = Cotizacion.objects.get(pk=cot["id"]).fecha_aprobacion
    assert proyecto.fecha_inicio is None
    assert (proyecto.anio, proyecto.mes) == (aprobada.year, aprobada.month)


def test_fechas_invertidas_no_aprueban(api_operacion):
    cot = crear_cotizacion(api_operacion, [item("ASIST", "100000")])
    r = api_operacion.post(
        f"{URL}{cot['id']}/aprobar/", {"fecha_inicio": "2026-09-10", "fecha_fin": "2026-09-01"}, format="json"
    )
    assert r.status_code == 400
    assert Cotizacion.objects.get(pk=cot["id"]).estado == Cotizacion.Estado.BORRADOR
    assert not Proyecto.objects.exists()


def test_rechazar_no_crea_proyecto(api_operacion):
    cot = crear_cotizacion(api_operacion, [item("ASIST", "100000")])
    api_operacion.post(f"{URL}{cot['id']}/rechazar/")
    assert not Proyecto.objects.exists()


def test_repartir_mayor_residuo():
    assert repartir(D("100.00"), {1: D("1"), 2: D("1"), 3: D("1")}) == {1: D("33.34"), 2: D("33.33"), 3: D("33.33")}
    assert repartir(D("0"), {1: D("0")}) == {1: D("0.00")}
    partes = repartir(D("1049660.00"), {1: D("333333"), 2: D("333333"), 3: D("333334")})
    assert sum(partes.values()) == D("1049660.00")
