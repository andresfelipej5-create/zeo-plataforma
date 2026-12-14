"""E7-1: rentabilidad por trabajo y agregada (RF-70, RF-71). Margen = valor antes de IVA − costos vigentes de
proveedores (T-12, D-07). Datos inventados (CLAUDE.md §6)."""

from decimal import Decimal

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.costos.tests.factories import CostoFactory
from apps.proyectos.models import Proyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.reportes import rentabilidad
from apps.terceros.tests.factories import ClienteFactory

pytestmark = pytest.mark.django_db

D = Decimal
URL = "/api/v1/rentabilidad/"


@pytest.fixture
def escenario():
    jb = Empresa.objects.get(codigo="JB")
    uno, dos = ClienteFactory(nombre="Cliente Uno"), ClienteFactory(nombre="Cliente Dos")
    transporte = CategoriaConcepto.objects.get(codigo="TRANSP")
    # Septiembre: un trabajo con costos y uno sin costos (equipo propio, D-07).
    p1 = ProyectoFactory(cliente=uno, mes=9, valor_neto=1000000, estado=Proyecto.Estado.REALIZADO)
    CostoFactory(proyecto=p1, valor=300000)
    CostoFactory(proyecto=p1, valor=100000, categoria=transporte)
    CostoFactory(proyecto=p1, valor=999999, activo=False)  # anulado: no cuenta
    p2 = ProyectoFactory(cliente=uno, mes=9, valor_neto=500000, estado=Proyecto.Estado.REALIZADO)
    # Octubre, otra empresa y otro cliente: con pérdida y todavía programado.
    p3 = ProyectoFactory(empresa=jb, cliente=dos, mes=10, valor_neto=200000)
    CostoFactory(proyecto=p3, valor=250000)
    # Cancelado: no cuenta aunque tenga costos.
    p4 = ProyectoFactory(cliente=dos, mes=10, valor_neto=800000, estado=Proyecto.Estado.CANCELADO)
    CostoFactory(proyecto=p4, valor=100000)
    # Otro año: fuera del filtro de año.
    ProyectoFactory(cliente=uno, anio=2025, mes=9, valor_neto=700000)
    return {"uno": uno, "dos": dos, "p1": p1, "p2": p2, "p3": p3, "p4": p4}


def test_margen_con_y_sin_costos(escenario):
    datos = rentabilidad.rentabilidad({"anio": 2026})
    filas = {f["id"]: f for f in datos["proyectos"]}
    p1 = filas[escenario["p1"].pk]
    assert (p1["valor"], p1["costos"], p1["margen"], p1["porcentaje"]) == (
        D("1000000.00"),
        D("400000.00"),
        D("600000.00"),
        D("60.0"),
    )
    p2 = filas[escenario["p2"].pk]
    assert (p2["costos"], p2["margen"], p2["porcentaje"], p2["sin_costos"]) == (
        D("0.00"),
        D("500000.00"),
        D("100.0"),
        True,
    )
    p3 = filas[escenario["p3"].pk]
    assert (p3["margen"], p3["porcentaje"], p3["completo"]) == (D("-50000.00"), D("-25.0"), False)
    assert escenario["p4"].pk not in filas  # cancelado


def test_porcentaje_sin_valor_es_none():
    assert rentabilidad.porcentaje(D("-100"), D("0")) is None
    assert rentabilidad.porcentaje(D("1"), D("3")) == D("33.3")


def test_agregados_suman_los_trabajos(escenario):
    datos = rentabilidad.rentabilidad({"anio": 2026})
    t = datos["totales"]
    assert (t["cantidad"], t["valor"], t["costos"], t["margen"]) == (
        3,
        D("1700000.00"),
        D("650000.00"),
        D("1050000.00"),
    )
    assert t["porcentaje"] == D("61.8")  # sobre las sumas, no promedio de porcentajes
    assert (t["con_perdida"], t["sin_costos"], t["incompletos"]) == (1, 1, 1)

    meses = {m["clave"]: m["margen"] for m in datos["por_mes"]}
    assert meses == {"2026-09": D("1100000.00"), "2026-10": D("-50000.00")}
    clientes = {c["nombre"]: (c["cantidad"], c["margen"]) for c in datos["por_cliente"]}
    assert clientes == {"Cliente Uno": (2, D("1100000.00")), "Cliente Dos": (1, D("-50000.00"))}
    assert datos["por_cliente"][0]["nombre"] == "Cliente Uno"  # el que más deja primero
    empresas = {e["clave"]: e["margen"] for e in datos["por_empresa"]}
    assert empresas == {"ZEO": D("1100000.00"), "JB": D("-50000.00")}
    conceptos = {c["nombre"]: c["costos"] for c in datos["por_concepto"]}
    assert conceptos == {"Asistencia": D("550000.00"), "Transporte": D("100000.00")}


def test_filtros_y_orden(escenario):
    assert rentabilidad.rentabilidad({})["totales"]["cantidad"] == 4  # sin año: todos menos el cancelado
    assert rentabilidad.rentabilidad({"anio": 2026, "mes": 10})["totales"]["cantidad"] == 1
    assert rentabilidad.rentabilidad({"empresa": "JB"})["totales"]["margen"] == D("-50000.00")
    assert rentabilidad.rentabilidad({"anio": 2026, "cliente": escenario["uno"].pk})["totales"]["cantidad"] == 2
    assert rentabilidad.rentabilidad({"estado": Proyecto.Estado.REALIZADO})["totales"]["cantidad"] == 2
    assert rentabilidad.rentabilidad({"q": "dos"})["totales"]["cantidad"] == 1
    orden = [f["id"] for f in rentabilidad.rentabilidad({"anio": 2026, "orden": "porcentaje"})["proyectos"]]
    assert orden[0] == escenario["p3"].pk  # peor porcentaje primero
    orden = [f["id"] for f in rentabilidad.rentabilidad({"anio": 2026})["proyectos"]]
    assert orden[0] == escenario["p1"].pk  # por defecto: el que más deja


def test_rentabilidad_de_un_trabajo(escenario):
    datos = rentabilidad.rentabilidad_proyecto(escenario["p4"])
    assert (datos["margen"], datos["cancelado"]) == (D("700000.00"), True)
    datos = rentabilidad.rentabilidad_proyecto(escenario["p1"])
    assert [c["nombre"] for c in datos["por_concepto"]] == ["Asistencia", "Transporte"]


def test_api(api_contabilidad, api_operacion, escenario):
    r = api_contabilidad.get(URL, {"anio": 2026, "orden": "valor"})
    assert r.status_code == 200
    assert r.json()["totales"]["margen"] == "1050000.00"
    assert r.json()["proyectos"][0]["valor"] == "1000000.00"
    r = api_operacion.get(f"{URL}proyectos/{escenario['p2'].pk}/")
    assert r.json()["porcentaje"] == "100.00"
    assert api_operacion.get(URL, {"mes": 13}).status_code == 400
    assert api_operacion.get(f"{URL}proyectos/999999/").status_code == 404


def test_api_permisos(api, crear_usuario):
    from rest_framework.test import APIClient

    assert api.get(URL).status_code in (401, 403)
    sin_rol = APIClient()
    sin_rol.force_authenticate(crear_usuario("nadie"))
    assert sin_rol.get(URL).status_code == 403
    assert sin_rol.get(f"{URL}proyectos/1/").status_code == 403
