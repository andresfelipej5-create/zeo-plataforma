"""Calendario como base de la programación (T-33) y recordatorio diario (T-34)."""

import datetime

import pytest
from django.utils import timezone

from apps.core.models import Empresa
from apps.proyectos.models import Programacion, Proyecto
from apps.terceros.tests.factories import ClienteFactory

from .factories import ProyectoFactory

pytestmark = pytest.mark.django_db

URL = "/api/v1/proyectos/"
CAL = "/api/v1/programacion/"


def dia(n):
    return timezone.localdate() + datetime.timedelta(days=n)


# --- Crear un trabajo sin cotización directamente desde el calendario -----------------------------------------


def test_crear_trabajo_y_agendarlo_en_un_paso(api_operacion):
    r = api_operacion.post(
        URL,
        {
            "empresa": "JB",
            "cliente": ClienteFactory().pk,
            "descripcion": "Fotos de evento",
            "valor_neto": "800000",
            "agendar": {"desde": "2026-09-15", "hasta": "2026-09-17", "descripcion": "Evento", "hora_inicio": "08:00"},
        },
        format="json",
    )
    assert r.status_code == 201, r.content
    datos = r.json()
    assert "agendar" not in datos  # solo de escritura
    assert (datos["fecha_inicio"], datos["fecha_fin"]) == ("2026-09-15", "2026-09-17")
    assert (datos["anio"], datos["mes"]) == (2026, 9)
    assert datos["valor_neto"] == "800000.00"
    assert datos["cotizacion"] is None
    assert [(d["fecha"], d["hora_inicio"], d["descripcion"]) for d in datos["programacion"]] == [
        ("2026-09-15", "08:00:00", "Evento"),
        ("2026-09-16", "08:00:00", "Evento"),
        ("2026-09-17", "08:00:00", "Evento"),
    ]


def test_un_solo_dia_no_pone_fecha_final(api_operacion):
    r = api_operacion.post(
        URL,
        {"empresa": "ZEO", "cliente": ClienteFactory().pk, "agendar": {"desde": "2026-09-15", "hasta": "2026-09-15"}},
        format="json",
    )
    assert r.status_code == 201, r.content
    assert r.json()["fecha_fin"] is None


def test_rango_invertido_no_crea_nada(api_operacion):
    r = api_operacion.post(
        URL,
        {"empresa": "ZEO", "cliente": ClienteFactory().pk, "agendar": {"desde": "2026-09-15", "hasta": "2026-09-10"}},
        format="json",
    )
    assert r.status_code == 400
    assert "agendar.hasta" in str(r.json()) or "hasta" in str(r.json())
    assert not Proyecto.objects.exists()


def test_rango_muy_largo_no_crea_el_proyecto(api_operacion):
    """Si agendar falla, el proyecto tampoco queda creado (misma transacción)."""
    r = api_operacion.post(
        URL,
        {"empresa": "ZEO", "cliente": ClienteFactory().pk, "agendar": {"desde": "2026-01-01", "hasta": "2026-12-31"}},
        format="json",
    )
    assert r.status_code == 400
    assert not Proyecto.objects.exists()


def test_mover_un_dia_a_una_fecha_ya_agendada_falla(api_operacion):
    proyecto = ProyectoFactory()
    Programacion.objects.create(proyecto=proyecto, fecha="2026-09-01")
    otro = Programacion.objects.create(proyecto=proyecto, fecha="2026-09-02")
    r = api_operacion.patch(f"{CAL}{otro.pk}/", {"fecha": "2026-09-01"}, format="json")
    assert r.status_code == 400
    r = api_operacion.patch(f"{CAL}{otro.pk}/", {"fecha": "2026-09-05", "hora_inicio": "07:00"}, format="json")
    assert r.status_code == 200, r.content


def test_lugar_al_agendar_y_estado_del_proyecto_en_el_calendario(api_operacion):
    """T-62: el día agendado guarda dónde es, y el calendario trae el estado del proyecto para colorearlo."""
    proyecto = ProyectoFactory()
    r = api_operacion.post(
        f"{URL}{proyecto.pk}/agendar/",
        {"desde": "2026-09-01", "hasta": "2026-09-02", "lugar": "Estudio Chapinero"},
        format="json",
    )
    assert r.status_code == 201, r.content
    r = api_operacion.get(CAL, {"desde": "2026-09-01", "hasta": "2026-09-30"})
    dias = r.json()
    dias = dias["results"] if isinstance(dias, dict) else dias
    assert [d["lugar"] for d in dias] == ["Estudio Chapinero", "Estudio Chapinero"]
    assert dias[0]["proyecto_estado"] == "PROGRAMADO"
    assert dias[0]["proyecto_estado_nombre"] == "Programado"
    # El lugar también se cambia al editar el día, y es opcional.
    r = api_operacion.patch(f"{CAL}{dias[0]['id']}/", {"lugar": ""}, format="json")
    assert r.status_code == 200, r.content
    assert r.json()["lugar"] == ""


def test_filtro_sin_agendar(api_operacion):
    con_dia = ProyectoFactory()
    Programacion.objects.create(proyecto=con_dia, fecha="2026-09-01")
    quitado = ProyectoFactory()
    Programacion.objects.create(proyecto=quitado, fecha="2026-09-01", activo=False)
    sin = ProyectoFactory()
    ids = {p["id"] for p in api_operacion.get(URL, {"agendado": "false"}).json()["results"]}
    assert ids == {quitado.pk, sin.pk}
    ids = {p["id"] for p in api_operacion.get(URL, {"agendado": "true"}).json()["results"]}
    assert ids == {con_dia.pk}


# --- Recordatorio diario ----------------------------------------------------------------------------------------


def test_agenda_de_hoy_y_la_semana(api_operacion):
    rio = ProyectoFactory(cliente=ClienteFactory(nombre="RIO"))
    Programacion.objects.create(proyecto=rio, fecha=dia(0), descripcion="Rodaje")
    Programacion.objects.create(proyecto=rio, fecha=dia(1))
    Programacion.objects.create(proyecto=rio, fecha=dia(8))  # fuera de la semana
    Programacion.objects.create(proyecto=rio, fecha=dia(-1))  # ya pasó
    Programacion.objects.create(proyecto=rio, fecha=dia(2), activo=False)  # quitado
    cancelado = ProyectoFactory(estado=Proyecto.Estado.CANCELADO)
    Programacion.objects.create(proyecto=cancelado, fecha=dia(0))
    ProyectoFactory()  # programado sin días

    r = api_operacion.get(f"{CAL}agenda/")
    assert r.status_code == 200
    datos = r.json()
    assert datos["hoy"] == str(dia(0))
    assert [(d["fecha"], d["proyecto_cliente"]) for d in datos["dias"]] == [(str(dia(0)), "RIO"), (str(dia(1)), "RIO")]
    assert datos["sin_agendar"] == 1


def test_agenda_por_empresa_y_permisos(api, api_contabilidad):
    jb = ProyectoFactory(empresa=Empresa.objects.get(codigo="JB"))
    Programacion.objects.create(proyecto=jb, fecha=dia(0))
    ProyectoFactory()  # ZEO sin días
    datos = api_contabilidad.get(f"{CAL}agenda/", {"empresa": "ZEO"}).json()
    assert datos["dias"] == []
    assert datos["sin_agendar"] == 1
    datos = api_contabilidad.get(f"{CAL}agenda/", {"empresa": "JB"}).json()
    assert len(datos["dias"]) == 1
    assert datos["sin_agendar"] == 0
    assert api.get(f"{CAL}agenda/").status_code == 403
