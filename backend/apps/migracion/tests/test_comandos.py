"""Comandos del ETL: el flujo completo de la guía de ejecución, con los libros sintéticos."""

from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from apps.migracion.models import Decision, Homologacion, Lote
from apps.proyectos.models import Proyecto

pytestmark = pytest.mark.django_db


def correr(*args) -> str:
    salida = StringIO()
    call_command(*args, stdout=salida, stderr=StringIO())
    return salida.getvalue()


def test_flujo_completo_por_comandos(libros, admin, sin_respaldo):
    assert "registrado" in correr("etl_extraer", "--archivo", str(libros["CG_ZEO"]), "--codigo", "CG_ZEO")
    assert "ya estaba registrado" in correr("etl_extraer", "--archivo", str(libros["CG_ZEO"]), "--codigo", "CG_ZEO")
    correr("etl_extraer", "--archivo", str(libros["CG_JB"]), "--codigo", "CG_JB")
    assert "transformado" in correr("etl_transformar", "--corte", "2026-12-06")

    for h in Homologacion.objects.filter(estado=Homologacion.Estado.PROPUESTA):
        correr("etl_homologar", "--id", str(h.pk), "--usuario", "andres")
    assert "Homologaciones por aprobar: 0" in correr("etl_estado")

    correr("etl_transformar", "--corte", "2026-12-06")
    lote = Lote.objects.latest("pk")
    assert "Ensayo correcto" in correr("etl_cargar", "--lote", str(lote.pk))
    assert not Proyecto.objects.exists()

    with pytest.raises(CommandError, match="--confirmar"):
        correr("etl_cargar", "--lote", str(lote.pk), "--definitivo", "--usuario", "andres")
    with pytest.raises(SystemExit) as salida:  # sin aprobar: compuertas → código 2
        correr("etl_cargar", "--lote", str(lote.pk), "--definitivo", "--confirmar", "--usuario", "andres")
    assert salida.value.code == 2

    correr("etl_aprobar", "--lote", str(lote.pk), "--usuario", "andres")
    with pytest.raises(SystemExit):  # aprobado, pero sin lo declarado en el 350 de enero (C-16, D-39)
        correr("etl_cargar", "--lote", str(lote.pk), "--definitivo", "--confirmar", "--usuario", "andres")

    correr("etl_declaracion", "--periodo", "2026-01", "--valor", "20000", "--fuente", "350", "--usuario", "andres")
    correr("etl_transformar", "--corte", "2026-12-06")
    lote = Lote.objects.latest("pk")
    correr("etl_cargar", "--lote", str(lote.pk))
    correr("etl_aprobar", "--lote", str(lote.pk), "--usuario", "andres")
    assert "cargado" in correr(
        "etl_cargar", "--lote", str(lote.pk), "--definitivo", "--confirmar", "--usuario", "andres"
    )
    assert Proyecto.objects.count() == 8

    with pytest.raises(CommandError, match="--confirmar"):
        correr("etl_revertir", "--lote", str(lote.pk), "--usuario", "andres")
    assert "revertido" in correr("etl_revertir", "--lote", str(lote.pk), "--usuario", "andres", "--confirmar")
    assert not Proyecto.objects.exists()


def test_decidir_lee_json_o_texto_y_exige_motivo(admin):
    correr(
        "etl_decidir",
        "--clave",
        "A",
        "--campo",
        "excluir",
        "--valor",
        "true",
        "--motivo",
        "P-61",
        "--usuario",
        "andres",
    )
    correr(
        "etl_decidir",
        "--clave",
        "B",
        "--campo",
        "medio",
        "--valor",
        "EFECTIVO",
        "--motivo",
        "P-50",
        "--usuario",
        "andres",
    )
    assert Decision.objects.get(clave_natural="A").valor is True
    assert Decision.objects.get(clave_natural="B").valor == "EFECTIVO"
    with pytest.raises(CommandError):
        correr(
            "etl_decidir",
            "--clave",
            "C",
            "--campo",
            "excluir",
            "--valor",
            "true",
            "--motivo",
            " ",
            "--usuario",
            "andres",
        )


def test_errores_claros(db):
    with pytest.raises(CommandError, match="No existe el lote 999"):
        correr("etl_reporte", "--lote", "999")
    with pytest.raises(CommandError, match="AAAA-MM-DD"):
        correr("etl_transformar", "--corte", "06/12/2026")
    with pytest.raises(CommandError, match="No existe el usuario"):
        correr("etl_decidir", "--clave", "A", "--campo", "x", "--valor", "1", "--motivo", "m", "--usuario", "nadie")
