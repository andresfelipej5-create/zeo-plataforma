"""D-38 y D-39: tarifas de retención a proveedores (4 % / 6 %) y cuadre con el formulario 350 (C-16)."""

import datetime
from decimal import Decimal
from io import StringIO

import pytest
from django.core.management import CommandError, call_command

from apps.catalogos.models import ParametroTributario
from apps.costos.models import PagoProveedor
from apps.migracion.carga import cargar_definitivo, compuertas, ensayar
from apps.migracion.decisiones import registrar_decision
from apps.migracion.declaraciones import ErrorDeclaracion, registrar_declaracion
from apps.migracion.models import DeclaracionRetencion, RegistroStaging
from apps.migracion.transformacion import transformar

from .conftest import CORTE

pytestmark = pytest.mark.django_db
E = RegistroStaging.Estado
TODAS = set(range(1, 8))
PAGO = "CG_ZEO|EGRESOS MES|4"


def pago(lote):
    return lote.registros.filter(clave_natural=PAGO).get()


def tarifas(declarante, no_declarante):
    """Cambia las tarifas a proveedores SOLO para la prueba (valores inventados)."""
    for codigo, pct in (("RF_SERV_D", declarante), ("RF_SERV_ND", no_declarante)):
        ParametroTributario.objects.filter(codigo=codigo).update(porcentaje=Decimal(pct))


# --- R-G2 con las tarifas a proveedores (D-39) -----------------------------------------------------------------


def test_pago_que_cuadra_con_la_tarifa_de_declarante(lote_listo):
    p = pago(lote_listo)
    assert p.entidad == "PAGO_PROVEEDOR" and p.estado == E.VALIDO
    assert (p.datos["tarifa_fte"], p.datos["pct_fte"]) == ("RF_SERV_D", "0.04000")
    assert "retencion_no_declarante" not in p.motivos


def test_pago_que_cuadra_con_la_tarifa_de_no_declarante_queda_por_revisar(lote_listo):
    tarifas("0.05", "0.04")
    p = pago(transformar(fecha_corte=CORTE))
    assert p.entidad == "PAGO_PROVEEDOR" and p.estado == E.REVISAR
    assert p.datos["tarifa_fte"] == "RF_SERV_ND" and "retencion_no_declarante" in p.motivos


def test_dos_tarifas_que_cuadran_no_se_eligen_al_azar(lote_listo):
    tarifas("0.04", "0.04")
    p = pago(transformar(fecha_corte=CORTE))
    assert p.entidad == "EGRESO" and p.estado == E.SIN_DESTINO and "egreso_con_varios_cuadres" in p.motivos


def test_ya_no_usa_la_retencion_que_hacen_los_clientes(lote_listo):
    """RTE_FTE es lo que los clientes le retienen a ZËO; a los proveedores se les aplica RF_SERV_*."""
    ParametroTributario.objects.filter(codigo__in=["RF_SERV_D", "RF_SERV_ND"]).delete()
    p = pago(transformar(fecha_corte=CORTE))
    assert p.entidad == "EGRESO" and p.estado == E.SIN_DESTINO


def test_la_tarifa_queda_en_las_notas_del_pago(lote_listo, admin, sin_respaldo):
    ensayar(lote_listo, TODAS)
    lote_listo.refresh_from_db()
    from apps.migracion.carga import aprobar_ensayo

    aprobar_ensayo(lote_listo, admin)
    cargar_definitivo(lote_listo, TODAS, admin)
    assert "Retención en la fuente 4 % (servicios, proveedor declarante)" in PagoProveedor.objects.get().notas


# --- C-16: formulario 350 -------------------------------------------------------------------------------------


def test_c16_cuadra_con_lo_declarado(lote_listo):
    c16 = lote_listo.controles["C-16"]
    assert not c16.get("pendiente") and Decimal(c16["residual"]) == 0
    assert c16["meses"]["2026-01"] == {
        "cargado": "20000.00",
        "explicado": "0.00",
        "declarado": "20000.00",
        "residual": "0.00",
    }


def test_c16_diferencia_sin_explicar_hace_fallar_el_ensayo(lote_listo, admin):
    registrar_declaracion(periodo="2026-01", valor="25000", fuente="350 corregido", usuario=admin)
    lote = transformar(fecha_corte=CORTE)
    assert Decimal(lote.controles["C-16"]["residual"]) == Decimal("5000")
    assert "Control C-16 con residual" in ensayar(lote, TODAS)["fallas"]
    # Una persona explica la diferencia (p. ej. una retención a un pago que no está en PROV).
    registrar_decision(
        clave="C-16|2026-01",
        campo="diferencia_explicada",
        valor="5000",
        justificacion="Retención a un egreso sin costo (P-46)",
        usuario=admin,
    )
    lote = transformar(fecha_corte=CORTE)
    assert Decimal(lote.controles["C-16"]["residual"]) == 0
    assert ensayar(lote, TODAS)["fallas"] == []


def test_c16_sin_declaracion_impide_cargar_la_fase_7(lote_listo, admin):
    DeclaracionRetencion.objects.all().delete()
    lote = transformar(fecha_corte=CORTE)
    c16 = lote.controles["C-16"]
    assert c16["pendiente"] and c16["sin_declaracion"] == ["2026-01"]
    assert ensayar(lote, TODAS)["fallas"] == []  # el piloto puede seguir
    lote.refresh_from_db()
    assert any(p.startswith("C-16") for p in compuertas(lote, TODAS, admin))
    assert not any(p.startswith("C-16") for p in compuertas(lote, {1, 2}, admin))


def test_declarar_despues_de_transformar_obliga_a_transformar_otra_vez(lote_listo, admin):
    ensayar(lote_listo, TODAS)
    lote_listo.refresh_from_db()
    registrar_declaracion(periodo="2026-02", valor="1000", fuente="350 de febrero", usuario=admin)
    assert any("cambiaron después de transformar" in p for p in compuertas(lote_listo, TODAS, admin))


# --- Registro de lo declarado ---------------------------------------------------------------------------------


def test_registrar_declaracion_reemplaza_el_mes(admin):
    registrar_declaracion(periodo="2026-03", valor="1000", fuente="350 n.º 1", usuario=admin)
    d = registrar_declaracion(periodo="2026-03", valor="1500.50", fuente="350 corrección", usuario=admin)
    assert DeclaracionRetencion.objects.count() == 1
    assert (d.periodo, d.valor, d.fuente) == (datetime.date(2026, 3, 1), Decimal("1500.50"), "350 corrección")


@pytest.mark.parametrize(
    "periodo,valor,fuente,mensaje",
    [
        ("03/2026", "1000", "350", "AAAA-MM"),
        ("2026-13", "1000", "350", "AAAA-MM"),
        ("2026-03", "mil", "350", "número"),
        ("2026-03", "-5", "350", "positivo"),
        ("2026-03", "10.555", "350", "dos decimales"),
        ("2026-03", "1000", " ", "de dónde sale"),
    ],
)
def test_registrar_declaracion_valida(admin, periodo, valor, fuente, mensaje):
    with pytest.raises(ErrorDeclaracion, match=mensaje):
        registrar_declaracion(periodo=periodo, valor=valor, fuente=fuente, usuario=admin)


def test_solo_un_administrador_registra_lo_declarado(crear_usuario):
    with pytest.raises(ErrorDeclaracion, match="administrador"):
        registrar_declaracion(
            periodo="2026-03", valor="1", fuente="350", usuario=crear_usuario("conta", "Contabilidad")
        )


def test_comando_etl_declaracion(admin):
    salida = StringIO()
    call_command(
        "etl_declaracion",
        "--periodo",
        "2026-04",
        "--valor",
        "7000",
        "--fuente",
        "350 abril",
        "--usuario",
        "andres",
        stdout=salida,
    )
    assert "2026-04 SERVICIOS: 7000" in salida.getvalue()
    listado = StringIO()
    call_command("etl_declaracion", stdout=listado)
    assert "ZEO 2026-04 SERVICIOS: 7000.00 (350 abril)" in listado.getvalue()
    with pytest.raises(CommandError, match="--periodo"):
        call_command("etl_declaracion", "--valor", "1", stdout=StringIO())
