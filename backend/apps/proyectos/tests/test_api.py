"""E3-2 y E3-3: API de proyectos (filtros, búsqueda, creación directa, permisos) y programación (calendario)."""

from decimal import Decimal

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.proyectos.models import Programacion
from apps.terceros.tests.factories import ClienteFactory

from .factories import ProyectoFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/proyectos/"
CAL = "/api/v1/programacion/"


# --- Lista, búsqueda y resumen ------------------------------------------------------------------------------------


def test_buscar_rio_septiembre(api_operacion):
    """Criterio de E3-2: buscar "rio septiembre" encuentra los proyectos de RIO de septiembre."""
    rio = ClienteFactory(nombre="RIO PRODUCCIONES")
    a = ProyectoFactory(cliente=rio, mes=9)
    ProyectoFactory(cliente=rio, mes=10)
    ProyectoFactory(mes=9)  # otro cliente
    r = api_operacion.get(URL, {"q": "rio septiembre"})
    assert [p["id"] for p in r.json()["results"]] == [a.pk]


def test_busqueda_por_anio_y_sin_tildes(api_operacion):
    a = ProyectoFactory(anio=2025, mes=3, referencia="CAMPAÑA")
    ProyectoFactory(anio=2026, mes=3, referencia="CAMPAÑA")
    r = api_operacion.get(URL, {"q": "campaña MARZO 2025"})
    assert [p["id"] for p in r.json()["results"]] == [a.pk]


def test_filtros_y_empresa(api_operacion):
    jb = Empresa.objects.get(codigo="JB")
    ProyectoFactory(empresa=jb)
    ProyectoFactory()
    assert api_operacion.get(URL, {"empresa": "JB"}).json()["count"] == 1
    assert api_operacion.get(URL, {"anio": 2026, "mes": 9}).json()["count"] == 2


def test_resumen(api_operacion):
    ProyectoFactory(valor_neto=1000000)
    ProyectoFactory(valor_neto=500000)
    datos = api_operacion.get(f"{URL}resumen/").json()
    assert datos["total_cantidad"] == 2
    assert datos["valor_neto"] == "1500000.00"


def test_permisos(api, api_contabilidad):
    assert api.get(URL).status_code == 403
    assert api_contabilidad.get(URL).status_code == 200
    r = api_contabilidad.post(URL, {"empresa": "ZEO"}, format="json")
    assert r.status_code == 403


# --- Crear sin cotización y editar ------------------------------------------------------------------------------


def test_crear_sin_cotizacion_con_desglose(api_operacion):
    cliente = ClienteFactory()
    asist = CategoriaConcepto.objects.get(codigo="ASIST")
    eqpo = CategoriaConcepto.objects.get(codigo="EQPO")
    r = api_operacion.post(
        URL,
        {
            "empresa": "ZEO",
            "cliente": cliente.pk,
            "referencia": "MARCA",
            "fecha_inicio": "2026-10-05",
            "valor_neto": "1",  # se ignora: manda el desglose
            "desglose": [{"categoria": asist.pk, "valor": "700000"}, {"categoria": eqpo.pk, "valor": "300000"}],
        },
        format="json",
    )
    assert r.status_code == 201, r.content
    datos = r.json()
    assert datos["valor_neto"] == "1000000.00"
    assert (datos["anio"], datos["mes"]) == (2026, 10)  # salen de la fecha de inicio
    assert datos["estado"] == "PROGRAMADO"


def test_crear_sin_fecha_exige_mes(api_operacion):
    r = api_operacion.post(URL, {"empresa": "ZEO", "cliente": ClienteFactory().pk}, format="json")
    assert r.status_code == 400
    r = api_operacion.post(
        URL, {"empresa": "ZEO", "cliente": ClienteFactory().pk, "anio": 2026, "mes": 11}, format="json"
    )
    assert r.status_code == 201, r.content


def test_desglose_con_concepto_repetido_falla(api_operacion):
    asist = CategoriaConcepto.objects.get(codigo="ASIST")
    r = api_operacion.post(
        URL,
        {
            "empresa": "ZEO",
            "cliente": ClienteFactory().pk,
            "anio": 2026,
            "mes": 1,
            "desglose": [{"categoria": asist.pk, "valor": "1"}, {"categoria": asist.pk, "valor": "2"}],
        },
        format="json",
    )
    assert r.status_code == 400


def test_proyecto_de_cotizacion_no_cambia_valor(api_operacion):
    from apps.cotizaciones.models import Cotizacion

    proyecto = ProyectoFactory()
    cot = Cotizacion.objects.create(
        empresa=proyecto.empresa,
        cliente=proyecto.cliente,
        numero="X-1",
        fecha="2026-09-01",
        pct_iva=0,
        pct_rte_fte=0,
        pct_rte_ica=0,
    )
    proyecto.cotizacion = cot
    proyecto.save()
    r = api_operacion.patch(f"{URL}{proyecto.pk}/", {"valor_neto": "5"}, format="json")
    assert r.status_code == 400
    # Lo demás sí se edita (fechas, notas); el mes se ajusta a la fecha de inicio.
    r = api_operacion.patch(f"{URL}{proyecto.pk}/", {"fecha_inicio": "2026-12-01", "notas": "ok"}, format="json")
    assert r.status_code == 200, r.content
    assert (r.json()["anio"], r.json()["mes"]) == (2026, 12)
    assert r.json()["valor_neto"] == "1000000.00"


def test_empresa_no_cambia_y_no_se_borra(api_admin):
    proyecto = ProyectoFactory()
    assert api_admin.patch(f"{URL}{proyecto.pk}/", {"empresa": "JB"}, format="json").status_code == 400
    assert api_admin.delete(f"{URL}{proyecto.pk}/").status_code == 405


# --- Programación / calendario -----------------------------------------------------------------------------------


def test_agendar_rango_salta_dias_ya_agendados(api_operacion):
    proyecto = ProyectoFactory()
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-02")
    r = api_operacion.post(
        f"{URL}{proyecto.pk}/agendar/",
        {"desde": "2026-09-01", "hasta": "2026-09-03", "descripcion": "Rodaje"},
        format="json",
    )
    assert r.status_code == 201, r.content
    assert r.json() == {"agendados": 2}
    assert proyecto.programacion.count() == 3


def test_agendar_rango_invertido_falla(api_operacion):
    proyecto = ProyectoFactory()
    r = api_operacion.post(f"{URL}{proyecto.pk}/agendar/", {"desde": "2026-09-05", "hasta": "2026-09-01"})
    assert r.status_code == 400


def test_calendario_por_rango_con_datos_del_proyecto(api_operacion):
    proyecto = ProyectoFactory(cliente=ClienteFactory(nombre="RIO"))
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-30")
    Programacion.objects.create(proyecto=proyecto, fecha="2026-10-01")
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-15", activo=False)
    r = api_operacion.get(CAL, {"desde": "2026-09-01", "hasta": "2026-09-30", "activo": "true"})
    assert r.status_code == 200
    assert [(d["fecha"], d["proyecto_cliente"], d["empresa_codigo"]) for d in r.json()] == [
        ("2026-09-30", "RIO", "ZEO")
    ]


def test_calendario_exige_rango(api_operacion):
    assert api_operacion.get(CAL).status_code == 400


def test_quitar_dia_del_calendario_sin_borrar(api_operacion, api_admin):
    dia = Programacion.objects.create(proyecto=ProyectoFactory(), fecha="2026-09-01")
    assert api_operacion.delete(f"{CAL}{dia.pk}/").status_code == 403  # Operación no tiene permiso de borrar
    assert api_admin.delete(f"{CAL}{dia.pk}/").status_code == 405  # y ni el Administrador puede: no se borra
    r = api_operacion.patch(f"{CAL}{dia.pk}/", {"activo": False}, format="json")
    assert r.status_code == 200
    dia.refresh_from_db()
    assert dia.activo is False


def test_horas_invertidas_fallan(api_operacion):
    proyecto = ProyectoFactory()
    r = api_operacion.post(
        CAL, {"proyecto": proyecto.pk, "fecha": "2026-09-01", "hora_inicio": "10:00", "hora_fin": "09:00"}
    )
    assert r.status_code == 400


def test_detalle_trae_desglose_y_programacion_activa(api_operacion):
    proyecto = ProyectoFactory()
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-01")
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-02", activo=False)
    datos = api_operacion.get(f"{URL}{proyecto.pk}/").json()
    assert [d["fecha"] for d in datos["programacion"]] == ["2026-09-01"]
    assert datos["desglose"] == []
    assert Decimal(datos["valor_neto"]) == Decimal("1000000")
