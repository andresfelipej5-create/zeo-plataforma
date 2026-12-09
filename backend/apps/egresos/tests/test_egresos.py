"""E10-1: egresos con categoría (servicio, API, resumen y permisos por rol). Datos inventados."""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError, transaction

from apps.catalogos.models import CuentaBancaria
from apps.core.models import Empresa
from apps.egresos import services
from apps.egresos.models import CategoriaEgreso, Egreso
from apps.terceros.tests.factories import ProveedorFactory

from .factories import EgresoFactory

pytestmark = pytest.mark.django_db

EGRESOS = "/api/v1/egresos/"
CATEGORIAS = "/api/v1/categorias-egreso/"


def cat(codigo):
    return CategoriaEgreso.objects.get(codigo=codigo)


def nuevo(**extra):
    return {
        "empresa": "ZEO",
        "fecha": "2026-10-05",
        "categoria": cat("ARRIENDO").pk,
        "concepto": "Arriendo oficina de octubre",
        "valor": "2500000",
        "cuenta": CuentaBancaria.objects.get(codigo="BC").pk,
        "beneficiario": "Arrendador de prueba",
        **extra,
    }


# --- Categorías ---------------------------------------------------------------------------------------------------


def test_categorias_iniciales(api_operacion):
    r = api_operacion.get(CATEGORIAS, {"activo": "true"})
    assert r.status_code == 200
    codigos = [c["codigo"] for c in r.json()]
    assert codigos[:3] == ["IMPUESTOS", "NOMINA", "CONTABILIDAD"]
    assert len(codigos) == 10
    fijas = api_operacion.get(CATEGORIAS, {"es_gasto_fijo": "true"}).json()
    assert {c["codigo"] for c in fijas} == {"ARRIENDO", "SERVICIOS"}
    assert all(c["descripcion"] for c in r.json())


# --- Registrar y editar -------------------------------------------------------------------------------------------


def test_registrar_egreso(api_operacion):
    r = api_operacion.post(EGRESOS, nuevo(), format="json")
    assert r.status_code == 201, r.content
    d = r.json()
    assert (d["empresa"], d["valor"], d["categoria_nombre"]) == ("ZEO", "2500000.00", "Arriendo")
    assert d["cuenta_nombre"] == "Bancolombia"
    assert d["pagado_a"] == "Arrendador de prueba"
    egreso = Egreso.objects.get(pk=d["id"])
    assert egreso.creado_por.username == "operacion"
    assert egreso.activo


def test_egreso_a_un_proveedor_y_sin_cuenta(api_operacion):
    prov = ProveedorFactory(nombre="PROVEEDOR INVENTADO")
    r = api_operacion.post(
        EGRESOS,
        nuevo(categoria=cat("PROVEEDORES").pk, proveedor=prov.pk, beneficiario="", cuenta=None, empresa="JB"),
        format="json",
    )
    assert r.status_code == 201, r.content
    assert (r.json()["pagado_a"], r.json()["cuenta_nombre"], r.json()["empresa"]) == ("PROVEEDOR INVENTADO", "", "JB")


@pytest.mark.parametrize(
    "cambio, campo",
    [
        ({"valor": "0"}, "valor"),
        ({"valor": "-5"}, "valor"),
        ({"valor": "1.234"}, "valor"),
        ({"empresa": "OTRA"}, "empresa"),
        ({"fecha": ""}, "fecha"),
        ({"concepto": ""}, "concepto"),
    ],
)
def test_entradas_invalidas(api_operacion, cambio, campo):
    r = api_operacion.post(EGRESOS, nuevo(**cambio), format="json")
    assert r.status_code == 400
    assert campo in r.json()


def test_concepto_solo_espacios(api_operacion):
    r = api_operacion.post(EGRESOS, nuevo(concepto="   "), format="json")
    assert r.status_code == 400


@pytest.mark.parametrize("que", ["categoria", "cuenta", "proveedor", "empresa"])
def test_no_se_elige_algo_desactivado(api_operacion, que):
    if que == "categoria":
        cambio, objeto = {}, cat("ARRIENDO")
    elif que == "cuenta":
        cambio, objeto = {}, CuentaBancaria.objects.get(codigo="BC")
    elif que == "proveedor":
        objeto = ProveedorFactory()
        cambio = {"proveedor": objeto.pk}
    else:
        cambio, objeto = {}, Empresa.objects.get(codigo="ZEO")
    objeto.activo = False
    objeto.save()
    r = api_operacion.post(EGRESOS, nuevo(**cambio), format="json")
    assert r.status_code == 400
    assert "desactivad" in str(r.json())


def test_editar_conserva_lo_desactivado_que_ya_tenia(api_operacion):
    egreso = EgresoFactory(categoria=cat("COMPRAS"))
    CategoriaEgreso.objects.filter(codigo="COMPRAS").update(activo=False)
    cambio = {"valor": "150000", "categoria": egreso.categoria_id}
    r = api_operacion.patch(f"{EGRESOS}{egreso.pk}/", cambio, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["valor"] == "150000.00"
    r = api_operacion.patch(f"{EGRESOS}{egreso.pk}/", {"concepto": "Otro concepto"}, format="json")
    assert r.status_code == 200
    assert r.json()["concepto"] == "Otro concepto"


def test_anulado_no_se_edita_ni_se_anula_dos_veces(api_admin):
    egreso = EgresoFactory()
    r = api_admin.post(f"{EGRESOS}{egreso.pk}/anular/")
    assert r.status_code == 200 and r.json()["activo"] is False
    assert api_admin.patch(f"{EGRESOS}{egreso.pk}/", {"valor": "1"}, format="json").status_code == 400
    r = api_admin.post(f"{EGRESOS}{egreso.pk}/anular/")
    assert r.status_code == 400
    assert "ya estaba anulado" in r.json()["detail"]


def test_servicio_exige_empresa_y_categoria(crear_usuario):
    usuario = crear_usuario()
    base = {"fecha": datetime.date(2026, 10, 1), "concepto": "x", "valor": Decimal("10")}
    with pytest.raises(services.ErrorEgreso, match="empresa"):
        services.guardar_egreso(datos={**base, "categoria": cat("OTROS")}, usuario=usuario)
    with pytest.raises(services.ErrorEgreso, match="categoría"):
        services.guardar_egreso(datos={**base, "empresa": Empresa.objects.get(codigo="ZEO")}, usuario=usuario)


def test_la_base_rechaza_valor_no_positivo():
    with transaction.atomic(), pytest.raises(IntegrityError):
        EgresoFactory(valor=0)


# --- Lista, filtros y resumen ---------------------------------------------------------------------------------------


def test_resumen_por_categoria_sin_anulados(api_operacion):
    EgresoFactory(categoria=cat("ARRIENDO"), valor=2000000)
    EgresoFactory(categoria=cat("SERVICIOS"), valor=300000)
    EgresoFactory(categoria=cat("SERVICIOS"), valor=200000)
    EgresoFactory(categoria=cat("SERVICIOS"), valor=999999, activo=False)
    r = api_operacion.get(f"{EGRESOS}resumen/")
    assert r.status_code == 200
    assert r.json() == {
        "cantidad": 3,
        "total": "2500000.00",
        "anulados": 1,
        "por_categoria": [
            {"categoria": cat("ARRIENDO").pk, "nombre": "Arriendo", "total": "2000000.00", "cantidad": 1},
            {"categoria": cat("SERVICIOS").pk, "nombre": "Servicios", "total": "500000.00", "cantidad": 2},
        ],
    }


def test_resumen_vacio(api_operacion):
    assert api_operacion.get(f"{EGRESOS}resumen/").json() == {
        "cantidad": 0,
        "total": "0.00",
        "anulados": 0,
        "por_categoria": [],
    }


def test_filtros_empresa_fechas_categoria_y_busqueda(api_operacion):
    jb = Empresa.objects.get(codigo="JB")
    a = EgresoFactory(fecha=datetime.date(2026, 9, 30), concepto="Internet de septiembre")
    b = EgresoFactory(fecha=datetime.date(2026, 10, 1), categoria=cat("IMPUESTOS"), beneficiario="DIAN")
    c = EgresoFactory(fecha=datetime.date(2026, 10, 15), empresa=jb, referencia="TRF-777")

    def ids(**filtros):
        return [e["id"] for e in api_operacion.get(EGRESOS, filtros).json()["results"]]

    assert ids(empresa="JB") == [c.pk]
    assert ids(desde="2026-10-01", hasta="2026-10-31") == [c.pk, b.pk]
    assert ids(categoria=cat("IMPUESTOS").pk) == [b.pk]
    assert ids(q="internet") == [a.pk]
    assert ids(q="dian") == [b.pk]
    assert ids(q="777") == [c.pk]
    r = api_operacion.get(f"{EGRESOS}resumen/", {"empresa": "ZEO", "desde": "2026-10-01"})
    assert r.json()["total"] == "100000.00"


# --- Permisos por rol -----------------------------------------------------------------------------------------------


def test_contabilidad_solo_consulta(api_contabilidad):
    egreso = EgresoFactory()
    assert api_contabilidad.get(EGRESOS).status_code == 200
    assert api_contabilidad.get(f"{EGRESOS}resumen/").status_code == 200
    assert api_contabilidad.get(CATEGORIAS).status_code == 200
    assert api_contabilidad.post(EGRESOS, nuevo(), format="json").status_code == 403
    assert api_contabilidad.patch(f"{EGRESOS}{egreso.pk}/", {"valor": "1"}, format="json").status_code == 403


def test_anular_es_solo_del_administrador(api_operacion):
    egreso = EgresoFactory()
    r = api_operacion.post(f"{EGRESOS}{egreso.pk}/anular/")
    assert r.status_code == 403
    egreso.refresh_from_db()
    assert egreso.activo


def test_no_se_borran(api_admin):
    egreso = EgresoFactory()
    assert api_admin.delete(f"{EGRESOS}{egreso.pk}/").status_code == 405
    assert api_admin.delete(f"{CATEGORIAS}{egreso.categoria_id}/").status_code == 405


def test_sin_sesion_no_hay_acceso(api):
    assert api.get(EGRESOS).status_code == 403
    assert api.get(CATEGORIAS).status_code == 403
