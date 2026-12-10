"""Transformación a staging: homologación, reglas, relaciones, decisiones y controles."""

from decimal import Decimal

import pytest

from apps.migracion.decisiones import registrar_decision
from apps.migracion.models import Homologacion, Lote, RegistroStaging
from apps.migracion.transformacion import transformar
from apps.terceros.tests.factories import ClienteFactory

from .conftest import CORTE, aprobar_todas

pytestmark = pytest.mark.django_db
E = RegistroStaging.Estado


def reg(lote, entidad, clave) -> RegistroStaging:
    return lote.registros.get(entidad=entidad, clave_natural=clave)


def test_sin_homologar_todo_queda_bloqueado_y_se_proponen_los_textos(extraidos):
    lote = transformar(fecha_corte=CORTE)
    assert reg(lote, "PROYECTO", "CG_ZEO|2026 GENERAL|4").estado == E.BLOQUEADO
    assert "tercero_sin_homologar" in reg(lote, "PROYECTO", "CG_ZEO|2026 GENERAL|4").motivos
    propuesta = Homologacion.objects.get(tipo="CLIENTE", texto_normalizado="CLIENTE ALFA (MARCA UNO")
    assert propuesta.estado == "PROPUESTA"
    assert (propuesta.destino_nombre, propuesta.referencia, propuesta.regla) == (
        "CLIENTE ALFA",
        "MARCA UNO",
        "primer_segmento",
    )
    assert not lote.registros.filter(entidad="CLIENTE").exists()  # nada se crea sin aprobación (R-T1)


def test_varias_formas_de_escribir_un_cliente_son_uno_solo(lote_listo):
    clientes = lote_listo.registros.filter(entidad="CLIENTE")
    assert sorted(c.datos["nombre"] for c in clientes) == [
        "CLIENTE ALFA",
        "CLIENTE BETA",
        "CLIENTE DELTA",
        "CLIENTE EPSILON",
        "CLIENTE GAMA",
    ]
    alfa = clientes.get(clave_natural="TERCERO|CLIENTE|CLIENTE ALFA")
    assert len(alfa.originales["textos"]) == 3 and alfa.estado == E.VALIDO


def test_nombre_que_ya_existe_en_la_plataforma_se_bloquea(extraidos, admin):
    ClienteFactory(nombre="Cliente Beta")
    transformar(fecha_corte=CORTE)
    aprobar_todas(admin)
    lote = transformar(fecha_corte=CORTE)
    beta = reg(lote, "CLIENTE", "TERCERO|CLIENTE|CLIENTE BETA")
    assert beta.estado == E.BLOQUEADO and "nombre_ya_existe_en_plataforma" in beta.motivos


def test_proyecto_con_dias_desglose_y_estado(lote_listo):
    p = reg(lote_listo, "PROYECTO", "CG_ZEO|2026 GENERAL|5")
    assert p.estado == E.VALIDO
    assert (p.datos["fecha_inicio"], p.datos["fecha_fin"], p.datos["dias"]) == ("2026-01-08", "2026-01-09", [8, 9])
    assert p.datos["estado"] == "REALIZADO" and p.datos["referencia"] == "MARCA DOS"
    p4 = reg(lote_listo, "PROYECTO", "CG_ZEO|2026 GENERAL|4")
    assert p4.datos["desglose"] == {"POSTPRO": "400000.00", "FOTOS": "600000.00"}


def test_totales_copias_y_control_d13_quedan_excluidos(lote_listo):
    assert reg(lote_listo, "PROYECTO", "CG_ZEO|2026 GENERAL|9").motivos == ["fila_total"]
    assert reg(lote_listo, "PROYECTO", "CG_ZEO|2026 GENERAL|13").motivos == ["copia_bajo_total_anio"]
    control = reg(lote_listo, "PROYECTO", "CG_ZEO|2026 GENERAL|8")
    assert control.estado == E.EXCLUIDO and "control_de_trabajo_jb" in control.motivos


def test_documento_consolidado_d26(lote_listo):
    d = reg(lote_listo, "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO103")
    assert d.estado == E.VALIDO
    assert d.datos["reparto"] == [["CG_ZEO|2026 GENERAL|5", "500000.00"], ["CG_ZEO|2026 GENERAL|6", "300000.00"]]
    assert (d.datos["subtotal"], d.datos["iva"], d.datos["total"]) == ("800000.00", "152000.00", "952000.00")
    assert d.filas_origen.count() == 2


def test_sin_fecha_de_emision_no_se_inventa(lote_listo):
    d = reg(lote_listo, "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO104")
    assert d.estado == E.BLOQUEADO and "sin_fecha_emision" in d.motivos
    pago = reg(lote_listo, "RECAUDO", "CG_ZEO|INGRESOS MES|8")
    assert pago.estado == E.BLOQUEADO and "dependencia_no_resuelta" in pago.motivos


def test_cuenta_de_cobro_repetida_con_otro_cliente_b2(lote_listo):
    cc = lote_listo.registros.filter(entidad="DOCUMENTO", clave_natural__startswith="DOC|JB|CUENTA_COBRO|CC001")
    assert cc.count() == 2
    assert all(d.estado == E.REVISAR and "numero_repetido" in d.motivos for d in cc)


def test_recaudo_con_retenciones_que_cuadran_al_peso(lote_listo):
    r = reg(lote_listo, "RECAUDO", "CG_ZEO|INGRESOS MES|4")
    assert r.estado == E.VALIDO
    assert r.datos["aplicaciones"] == [
        {
            "documento": "DOC|ZEO|FACTURA|ZEO101",
            "valor_aplicado": "1140340.00",
            "retencion_fuente": "40000.00",
            "retencion_ica": "9660.00",
        }
    ]
    assert r.datos["cuenta"] == "BC"


def test_recaudo_de_jb_sin_cuenta_se_marca(lote_listo):
    r = reg(lote_listo, "RECAUDO", "CG_JB|2026 GENERAL|4|RECAUDO")
    assert r.estado == E.REVISAR and r.motivos == ["cuenta_desconocida"]
    assert r.datos["aplicaciones"][0]["documento"] == "DOC|JB|CUENTA_COBRO|CC001|CG_JB|2026 GENERAL|4"


def test_cobro_sin_documento_espera_la_decision(lote_listo, admin):
    clave = "CG_ZEO|2026 GENERAL|7|COBRO"
    assert reg(lote_listo, "RECAUDO", clave).estado == E.BLOQUEADO
    registrar_decision(clave=clave, campo="medio", valor="EFECTIVO", justificacion="P-50: efectivo", usuario=admin)
    lote = transformar(fecha_corte=CORTE)
    r = reg(lote, "RECAUDO", clave)
    assert r.estado == E.REVISAR and r.datos["medio"] == "EFECTIVO"
    assert r.datos["aplicaciones"] == [{"proyecto": "CG_ZEO|2026 GENERAL|7", "valor_aplicado": "200000.00"}]


def test_saldo_inicial_exige_los_valores_de_la_factura_dian(lote_listo):
    """D-38: hay tarifas de 2025, pero la factura del saldo inicial no carga sin los valores de la DIAN."""
    d = reg(lote_listo, "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO90")
    assert d.datos["saldo_inicial"] and d.estado == E.BLOQUEADO
    assert "sin_valores_dian" in d.motivos and "sin_parametro_tributario" not in d.motivos
    assert (d.datos["subtotal"], d.datos["iva"], d.datos["total"]) == ("300000.00", "57000.00", "357000.00")
    p = reg(lote_listo, "PROYECTO", "SALDO2025|TERCERO|CLIENTE|CLIENTE DELTA")
    assert (p.datos["anio"], p.datos["mes"], p.datos["valor_neto"]) == (2025, 12, "300000.00")


def _dian(admin, clave, subtotal, iva, total):
    for campo, valor in (("subtotal_dian", subtotal), ("iva_dian", iva), ("total_dian", total)):
        registrar_decision(clave=clave, campo=campo, valor=valor, justificacion="P-54: portal DIAN", usuario=admin)


def test_saldo_inicial_con_la_factura_dian_que_cuadra(lote_listo, admin):
    _dian(admin, "DOC|ZEO|FACTURA|ZEO90", "300000", "57000", "357000")
    d = reg(transformar(fecha_corte=CORTE), "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO90")
    assert d.estado == E.REVISAR and d.motivos == ["saldo_inicial"]
    assert d.datos["dian"] == {"subtotal": "300000", "iva": "57000", "total": "357000"}


def test_factura_dian_distinta_del_calculo_bloquea(lote_listo, admin):
    """La plataforma calcula el IVA: si la DIAN dice otra cosa, no se carga un valor distinto al de la factura."""
    _dian(admin, "DOC|ZEO|FACTURA|ZEO103", "800000", "152001", "952001")
    d = reg(transformar(fecha_corte=CORTE), "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO103")
    assert d.estado == E.BLOQUEADO and "difiere_de_factura_dian" in d.motivos


def test_anulada_sin_reemplazo_confirmado(lote_listo):
    d = reg(lote_listo, "DOCUMENTO", "DOC|ZEO|FACTURA|ZEO100")
    assert d.estado == E.BLOQUEADO and "anulada_sin_reemplazo" in d.motivos


def test_costos_enlace_y_pago_conciliado(lote_listo):
    c4 = reg(lote_listo, "COSTO", "CG_ZEO|PROV|4")
    assert c4.estado == E.VALIDO and c4.datos["proyecto"] == "CG_ZEO|2026 GENERAL|4"
    assert (c4.datos["categoria"], c4.datos["fecha"], c4.datos["empresa"]) == ("FOTOS", "2026-01-05", "ZEO")
    assert reg(lote_listo, "COSTO", "CG_ZEO|PROV|5").datos["proyecto"] == "CG_ZEO|2026 GENERAL|5"
    pago = reg(lote_listo, "PAGO_PROVEEDOR", "CG_ZEO|EGRESOS MES|4")
    assert pago.estado == E.VALIDO and pago.datos["combinacion"] == "fuente_e_ica"
    total = sum(
        Decimal(a["valor"]) + Decimal(a["retencion_fuente"]) + Decimal(a["retencion_ica"])
        for a in pago.datos["aplicaciones"]
    )
    assert total == Decimal("500000")


def test_costo_pagado_sin_egreso_sin_valor_y_sin_trabajo(lote_listo):
    assert reg(lote_listo, "COSTO", "CG_ZEO|PROV|6").motivos == ["pagado_segun_excel_sin_egreso"]
    assert reg(lote_listo, "COSTO", "CG_ZEO|PROV|7").estado == E.BLOQUEADO
    sin = reg(lote_listo, "COSTO", "CG_ZEO|PROV|8")
    assert sin.estado == E.REVISAR and sin.datos["proyecto"] is None and "costo_sin_trabajo" in sin.motivos
    assert reg(lote_listo, "COSTO", "CG_ZEO|PROV|10").motivos == ["bloque_conciliacion_prov"]


def test_egresos_y_gastos_fijos_sin_destino(lote_listo):
    assert reg(lote_listo, "EGRESO", "CG_ZEO|EGRESOS MES|5").estado == E.SIN_DESTINO
    assert reg(lote_listo, "EGRESO", "CG_ZEO|EGRESOS MES|6").estado == E.EXCLUIDO
    gastos = lote_listo.registros.filter(entidad="GASTO_FIJO", estado=E.SIN_DESTINO)
    assert gastos.count() == 2


def test_decision_excluir_y_resolver_motivos(lote_listo, admin):
    registrar_decision(
        clave="CG_ZEO|PROV|8", campo="proyecto", valor="CG_ZEO|2026 GENERAL|7", justificacion="P-61", usuario=admin
    )
    registrar_decision(
        clave="CG_ZEO|2026 GENERAL|11", campo="excluir", valor=True, justificacion="prueba", usuario=admin
    )
    lote = transformar(fecha_corte=CORTE)
    costo = reg(lote, "COSTO", "CG_ZEO|PROV|8")
    assert costo.datos["proyecto"] == "CG_ZEO|2026 GENERAL|7" and "costo_sin_trabajo" not in costo.motivos
    assert reg(lote, "PROYECTO", "CG_ZEO|2026 GENERAL|11").estado == E.EXCLUIDO


def test_decision_nueva_reemplaza_la_anterior(admin):
    a = registrar_decision(clave="X", campo="medio", valor="CANJE", justificacion="uno", usuario=admin)
    b = registrar_decision(clave="X", campo="medio", valor="EFECTIVO", justificacion="dos", usuario=admin)
    a.refresh_from_db()
    assert not a.vigente and b.vigente


def test_conteos_y_controles_en_cero(lote_listo):
    for entidad, estados in lote_listo.conteos.items():
        assert sum(estados.values()) == lote_listo.registros.filter(entidad=entidad).count()
    for codigo in ("C-01", "C-02", "C-05", "C-09", "C-11", "C-12", "C-13", "C-03", "C-04"):
        assert Decimal(lote_listo.controles[codigo]["residual"]) == 0, codigo
    assert lote_listo.controles["C-01"]["excel"] == "3100000.00"
    assert lote_listo.controles["C-08"]["pendiente"]
    assert lote_listo.estado == Lote.Estado.TRANSFORMADO
