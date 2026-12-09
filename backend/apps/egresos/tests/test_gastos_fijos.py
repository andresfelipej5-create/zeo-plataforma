"""E10-2: gastos fijos planeados por mes frente a lo pagado (servicio, API y permisos). Datos inventados."""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.core.models import Empresa
from apps.egresos import selectors, services
from apps.egresos.models import CategoriaEgreso, GastoFijoMes

from .factories import EgresoFactory, GastoFijoFactory, GastoFijoMesFactory

pytestmark = pytest.mark.django_db

GASTOS = "/api/v1/gastos-fijos/"
EGRESOS = "/api/v1/egresos/"
OCT = datetime.date(2026, 10, 1)
HOY = datetime.date(2026, 10, 15)


def cat(codigo):
    return CategoriaEgreso.objects.get(codigo=codigo)


def zeo():
    return Empresa.objects.get(codigo="ZEO")


def nuevo(**extra):
    return {
        "empresa": "ZEO",
        "categoria": cat("ARRIENDO").pk,
        "concepto": "Arriendo oficina",
        "valor": "2500000",
        "dia_pago": 5,
        **extra,
    }


# --- Gasto fijo ----------------------------------------------------------------------------------------------------


def test_crear_gasto_fijo(api_operacion):
    r = api_operacion.post(GASTOS, nuevo(), format="json")
    assert r.status_code == 201, r.content
    d = r.json()
    assert (d["concepto"], d["valor"], d["dia_pago"], d["categoria_nombre"]) == (
        "Arriendo oficina",
        "2500000.00",
        5,
        "Arriendo",
    )
    assert d["activo"] is True


def test_concepto_no_se_repite_en_la_empresa(api_operacion):
    GastoFijoFactory(concepto="Internet sede 2")
    r = api_operacion.post(GASTOS, nuevo(concepto="INTERNET SEDE 2 "), format="json")
    assert r.status_code == 400
    assert "Ya hay un gasto fijo" in r.json()["detail"]
    # En la otra empresa sí se puede.
    assert api_operacion.post(GASTOS, nuevo(concepto="Internet sede 2", empresa="JB"), format="json").status_code == 201


@pytest.mark.parametrize(
    "cambio, campo",
    [
        ({"dia_pago": 0}, "dia_pago"),
        ({"dia_pago": 32}, "dia_pago"),
        ({"valor": "-1"}, "valor"),
        ({"concepto": ""}, "concepto"),
    ],
)
def test_entradas_invalidas(api_operacion, cambio, campo):
    r = api_operacion.post(GASTOS, nuevo(**cambio), format="json")
    assert r.status_code == 400
    assert campo in r.json()


def test_desactivar_y_no_se_borra(api_operacion, api_admin):
    gasto = GastoFijoFactory()
    r = api_operacion.patch(f"{GASTOS}{gasto.pk}/", {"activo": False}, format="json")
    assert r.status_code == 200 and r.json()["activo"] is False
    assert api_operacion.get(GASTOS, {"activo": "true"}).json() == []
    assert api_admin.delete(f"{GASTOS}{gasto.pk}/").status_code == 405


def test_con_pagos_no_cambia_de_empresa_ni_de_categoria(api_operacion):
    gasto = GastoFijoFactory()
    EgresoFactory(gasto_fijo=gasto, categoria=gasto.categoria)
    r = api_operacion.patch(f"{GASTOS}{gasto.pk}/", {"empresa": "JB"}, format="json")
    assert r.status_code == 400 and "empresa" in r.json()["detail"]
    r = api_operacion.patch(f"{GASTOS}{gasto.pk}/", {"categoria": cat("ARRIENDO").pk}, format="json")
    assert r.status_code == 400 and "categoría" in r.json()["detail"]
    assert api_operacion.patch(f"{GASTOS}{gasto.pk}/", {"valor": "250000"}, format="json").status_code == 200


def test_restricciones_en_la_base():
    with transaction.atomic(), pytest.raises(IntegrityError):
        GastoFijoFactory(dia_pago=40)
    with transaction.atomic(), pytest.raises(IntegrityError):
        GastoFijoMesFactory(periodo=datetime.date(2026, 10, 2))
    plan = GastoFijoMesFactory()
    with transaction.atomic(), pytest.raises(IntegrityError):
        GastoFijoMesFactory(gasto_fijo=plan.gasto_fijo)


# --- Preparar y planear el mes -------------------------------------------------------------------------------------


def test_preparar_mes_copia_el_valor_y_no_toca_lo_que_ya_existe(crear_usuario):
    usuario = crear_usuario()
    a = GastoFijoFactory(valor=100000)
    b = GastoFijoFactory(valor=300000)
    GastoFijoFactory(valor=999, activo=False)
    GastoFijoFactory(valor=50000, empresa=Empresa.objects.get(codigo="JB"))
    GastoFijoMesFactory(gasto_fijo=a, valor_planeado=120000)

    creados = services.preparar_mes(periodo=datetime.date(2026, 10, 20), usuario=usuario, empresa=zeo())
    assert [(p.gasto_fijo_id, p.valor_planeado, p.periodo) for p in creados] == [(b.pk, Decimal("300000"), OCT)]
    assert GastoFijoMes.objects.get(gasto_fijo=a).valor_planeado == Decimal("120000")
    assert services.preparar_mes(periodo=OCT, usuario=usuario, empresa=zeo()) == []
    assert len(services.preparar_mes(periodo=OCT, usuario=usuario)) == 1  # el de JB


def test_preparar_mes_por_api(api_operacion):
    GastoFijoFactory()
    r = api_operacion.post(f"{GASTOS}preparar-mes/", {"periodo": "2026-10", "empresa": "AMBAS"}, format="json")
    assert r.json() == {"creados": 1}
    assert api_operacion.post(f"{GASTOS}preparar-mes/", {"periodo": "2026-10"}, format="json").json() == {"creados": 0}
    assert api_operacion.post(f"{GASTOS}preparar-mes/", {"periodo": "10-2026"}, format="json").status_code == 400
    r = api_operacion.post(f"{GASTOS}preparar-mes/", {"periodo": "2026-10", "empresa": "XX"}, format="json")
    assert r.status_code == 400


def test_planear_un_mes_sin_cambiar_los_demas(api_operacion):
    gasto = GastoFijoFactory(valor=200000)
    GastoFijoMesFactory(gasto_fijo=gasto, periodo=datetime.date(2026, 9, 1))
    r = api_operacion.post(f"{GASTOS}{gasto.pk}/plan/", {"periodo": "2026-10", "valor": "230000"}, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["valor"] == "230000.00"
    r = api_operacion.post(f"{GASTOS}{gasto.pk}/plan/", {"periodo": "2026-10", "valor": "240000"}, format="json")
    assert GastoFijoMes.objects.filter(gasto_fijo=gasto).count() == 2
    planes = dict(GastoFijoMes.objects.filter(gasto_fijo=gasto).values_list("periodo", "valor_planeado"))
    assert planes == {datetime.date(2026, 9, 1): Decimal("200000"), OCT: Decimal("240000")}


def test_gasto_desactivado_no_se_planea_en_un_mes_nuevo(crear_usuario):
    gasto = GastoFijoFactory(activo=False)
    with pytest.raises(services.ErrorEgreso, match="desactivado"):
        services.planear_mes(gasto=gasto, periodo=OCT, valor=Decimal("1"), usuario=crear_usuario())


# --- Egreso que paga un gasto fijo ---------------------------------------------------------------------------------


def test_egreso_que_paga_un_gasto_fijo_toma_su_categoria(api_operacion):
    gasto = GastoFijoFactory(categoria=cat("ARRIENDO"))
    cuerpo = {
        "empresa": "ZEO",
        "fecha": "2026-10-05",
        "concepto": "Arriendo octubre",
        "valor": "1",
        "gasto_fijo": gasto.pk,
    }
    r = api_operacion.post(EGRESOS, cuerpo, format="json")
    assert r.status_code == 201, r.content
    assert (r.json()["categoria_nombre"], r.json()["gasto_fijo_concepto"]) == ("Arriendo", gasto.concepto)


@pytest.mark.parametrize(
    "cambio, mensaje",
    [({"empresa": "JB"}, "otra empresa"), ({"categoria": "COMPRAS"}, "es de la categoría")],
)
def test_egreso_y_gasto_fijo_deben_coincidir(api_operacion, cambio, mensaje):
    gasto = GastoFijoFactory()
    cuerpo = {"empresa": "ZEO", "fecha": "2026-10-05", "concepto": "x", "valor": "1", "gasto_fijo": gasto.pk, **cambio}
    if "categoria" in cuerpo:
        cuerpo["categoria"] = cat(cuerpo["categoria"]).pk
    r = api_operacion.post(EGRESOS, cuerpo, format="json")
    assert r.status_code == 400
    assert mensaje in str(r.json())


def test_gasto_fijo_desactivado_no_se_elige(api_operacion):
    gasto = GastoFijoFactory(activo=False)
    cuerpo = {"empresa": "ZEO", "fecha": "2026-10-05", "concepto": "x", "valor": "1", "gasto_fijo": gasto.pk}
    r = api_operacion.post(EGRESOS, cuerpo, format="json")
    assert r.status_code == 400 and "desactivado" in str(r.json())


# --- Planeado vs pagado del mes ------------------------------------------------------------------------------------


def test_mes_planeado_contra_pagado():
    arriendo = GastoFijoFactory(concepto="Arriendo", categoria=cat("ARRIENDO"), valor=2000000, dia_pago=5)
    internet = GastoFijoFactory(concepto="Internet", valor=150000, dia_pago=20)
    energia = GastoFijoFactory(concepto="Energía", valor=300000, dia_pago=None)
    agua = GastoFijoFactory(concepto="Agua", valor=80000, dia_pago=1)
    extra = GastoFijoFactory(concepto="Hosting", valor=50000)
    GastoFijoFactory(concepto="Sin plan", valor=10000)
    for g in (arriendo, internet, energia, agua):
        GastoFijoMesFactory(gasto_fijo=g)
    # Arriendo: abonó la mitad (atrasado: el 5 ya pasó). Agua: pagada de más. Hosting: pagado sin plan.
    EgresoFactory(gasto_fijo=arriendo, categoria=arriendo.categoria, valor=1000000, fecha=datetime.date(2026, 10, 6))
    EgresoFactory(gasto_fijo=agua, valor=90000, fecha=datetime.date(2026, 10, 2))
    EgresoFactory(gasto_fijo=extra, valor=50000, fecha=datetime.date(2026, 10, 3))
    EgresoFactory(gasto_fijo=internet, valor=150000, fecha=datetime.date(2026, 9, 30))  # mes anterior: no cuenta
    EgresoFactory(gasto_fijo=internet, valor=150000, fecha=datetime.date(2026, 10, 9), activo=False)  # anulado
    EgresoFactory(categoria=cat("SERVICIOS"), valor=70000, fecha=datetime.date(2026, 10, 9))  # sin asociar
    EgresoFactory(categoria=cat("IMPUESTOS"), valor=70000, fecha=datetime.date(2026, 10, 9))  # no es gasto fijo

    d = selectors.gastos_fijos_del_mes(datetime.date(2026, 10, 31), HOY)
    filas = {f["concepto"]: f for f in d["filas"]}
    assert [f["concepto"] for f in d["filas"]] == ["Internet", "Energía", "Arriendo", "Hosting", "Agua"]
    assert (filas["Arriendo"]["estado"], filas["Arriendo"]["falta"], filas["Arriendo"]["atrasado"]) == (
        "PARCIAL",
        Decimal("1000000"),
        True,
    )
    assert (filas["Internet"]["estado"], filas["Internet"]["atrasado"], filas["Internet"]["pagado"]) == (
        "PENDIENTE",
        False,
        Decimal("0"),
    )
    assert filas["Energía"]["fecha_pago"] is None and not filas["Energía"]["atrasado"]
    assert (filas["Agua"]["estado"], filas["Agua"]["falta"]) == ("PAGADO", Decimal("0"))
    assert (filas["Hosting"]["estado"], filas["Hosting"]["planeado"]) == ("SIN_PLAN", None)
    assert d["planeado"] == Decimal("2530000")
    assert d["pagado"] == Decimal("1140000")
    assert d["falta"] == Decimal("1000000") + Decimal("150000") + Decimal("300000")
    assert [s["concepto"] for s in d["sin_planear"]] == ["Hosting", "Sin plan"]
    assert d["sin_asociar"] == {"cantidad": 1, "total": Decimal("70000")}


def test_dia_31_en_un_mes_de_30():
    assert selectors.fecha_pago(datetime.date(2026, 11, 1), 31) == datetime.date(2026, 11, 30)
    assert selectors.fecha_pago(datetime.date(2026, 2, 1), 30) == datetime.date(2026, 2, 28)


def test_mes_por_api_y_filtro_de_empresa(api_contabilidad):
    jb = GastoFijoFactory(empresa=Empresa.objects.get(codigo="JB"), concepto="Celular JB")
    GastoFijoMesFactory(gasto_fijo=jb)
    GastoFijoMesFactory()
    r = api_contabilidad.get(f"{GASTOS}mes/", {"periodo": "2026-10", "empresa": "JB"})
    assert r.status_code == 200
    d = r.json()
    assert [f["concepto"] for f in d["filas"]] == ["Celular JB"]
    assert d["periodo"] == "2026-10" and d["planeado"] == "200000.00"
    assert d["filas"][0]["planeado"] == "200000.00"
    assert api_contabilidad.get(f"{GASTOS}mes/").status_code == 400


# --- Permisos ------------------------------------------------------------------------------------------------------


def test_contabilidad_solo_consulta(api_contabilidad):
    gasto = GastoFijoFactory()
    assert api_contabilidad.get(GASTOS).status_code == 200
    assert api_contabilidad.post(GASTOS, nuevo(), format="json").status_code == 403
    assert api_contabilidad.post(f"{GASTOS}preparar-mes/", {"periodo": "2026-10"}, format="json").status_code == 403
    r = api_contabilidad.post(f"{GASTOS}{gasto.pk}/plan/", {"periodo": "2026-10", "valor": "1"}, format="json")
    assert r.status_code == 403


def test_sin_sesion(api):
    assert api.get(GASTOS).status_code == 403
    assert api.get(f"{GASTOS}mes/", {"periodo": "2026-10"}).status_code == 403
