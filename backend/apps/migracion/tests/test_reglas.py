"""Reglas puras del ETL (sin base de datos)."""

import datetime
from decimal import Decimal

import pytest

from apps.migracion.reglas import catalogo, documentos, enlace, numeros, retenciones
from apps.migracion.reglas.fechas import dias_trabajo, leer_fecha, mes_de_titulo
from apps.migracion.reglas.texto import normalizar, palabras, partes_tercero

D = datetime.date


def n(v):
    return {"v": str(v), "t": "n"}


def s(v):
    return {"v": v, "t": "s"}


class TestTexto:
    def test_normaliza_sin_tildes_y_conserva_la_enie(self):
        assert normalizar("  Peña   Fotografía. ") == "PEÑA FOTOGRAFIA"

    @pytest.mark.parametrize(
        "texto,esperado",
        [
            ("ALFA (MARCA)", ("ALFA", "MARCA")),
            ("ALFA(MARCA)", ("ALFA", "MARCA")),
            ("ALFA/MARCA", ("ALFA", "MARCA")),
            ("ALFA", ("ALFA", "")),
        ],
    )
    def test_partes_del_tercero_solo_se_proponen(self, texto, esperado):
        assert partes_tercero(texto) == esperado

    def test_palabras_para_comparar(self):
        assert palabras("Cliente Alfa SAS", "Asist") == {"CLIENTE", "ALFA", "ASIST"}


class TestDinero:
    def test_numero_exacto(self):
        assert numeros.leer_dinero(n(1250000)) == (Decimal("1250000.00"), [])

    def test_redondeo_se_anota_pero_no_el_ruido_de_excel(self):
        valor, motivos = numeros.leer_dinero(n("1140340.0000000002"))
        assert valor == Decimal("1140340.00") and motivos == []
        valor, motivos = numeros.leer_dinero(n("1049660.123"))
        assert valor == Decimal("1049660.12") and "valor_redondeado" in motivos

    @pytest.mark.parametrize(
        "texto,esperado",
        [("4.682.000", "4682000"), ("$ 1.250.000", "1250000"), ("1.250.000,50", "1250000.50"), ("1250000", "1250000")],
    )
    def test_texto_inequivoco(self, texto, esperado):
        valor, motivos = numeros.leer_dinero(s(texto))
        assert valor == Decimal(esperado) and motivos == ["valor_texto"]

    @pytest.mark.parametrize("texto", ["1.250", "1,250", "mil"])
    def test_texto_ambiguo_queda_vacio(self, texto):
        assert numeros.leer_dinero(s(texto)) == (None, ["valor_ilegible"])

    def test_vacio_y_cero_son_distintos(self):
        assert numeros.leer_dinero(None) == (None, [])
        assert numeros.leer_dinero(n(0)) == (Decimal("0.00"), [])

    def test_error_y_negativo(self):
        assert numeros.leer_dinero({"v": "#REF!", "t": "e"}) == (None, ["formula_con_error"])
        assert numeros.leer_dinero(n(-5))[1] == ["valor_negativo"]

    def test_suma_en_fila(self):
        assert numeros.es_suma({"v": "", "t": "s", "f": "=SUM(G63:G65)"})
        assert not numeros.es_suma({"v": "1", "t": "n", "f": "=D4*1.19"})


class TestFechas:
    def test_fecha_de_celda_y_de_texto(self):
        assert leer_fecha({"v": "2026-03-14T00:00:00", "t": "d"}) == (D(2026, 3, 14), False, [])
        assert leer_fecha(s("14/03/26")) == (D(2026, 3, 14), False, [])

    def test_prefijo_p_marca_pagado(self):
        assert leer_fecha(s("P06/03/26")) == (D(2026, 3, 6), True, [])

    @pytest.mark.parametrize("texto", ["10/0142026", "6/13/08/2026", "31/02/2026"])
    def test_ilegible_no_se_corrige(self, texto):
        assert leer_fecha(s(texto)) == (None, False, ["fecha_ilegible"])

    def test_mes_de_titulo(self):
        assert mes_de_titulo("Septiembre") == 9 and mes_de_titulo("SETIEMBRE") == 9 and mes_de_titulo("TOTAL") is None

    @pytest.mark.parametrize(
        "texto,dias",
        [("3", [3]), ("3 Y 4", [3, 4]), ("3,4", [3, 4]), ("3-5", [3, 4, 5]), ("3 4", [3, 4])],
    )
    def test_dias_del_trabajo(self, texto, dias):
        r = dias_trabajo(s(texto), 2026, 4)
        assert r.dias == dias and r.inicio == D(2026, 4, dias[0]) and not r.motivos

    def test_duracion_sin_dia(self):
        r = dias_trabajo(s("5 DIAS"), 2026, 4)
        assert r.inicio is None and r.duracion == 5 and r.motivos == ["dias_sin_fecha"]

    def test_dia_imposible_y_sin_mes(self):
        assert dias_trabajo(s("31"), 2026, 2).motivos == ["fecha_imposible"]
        assert dias_trabajo(s("3"), 2026, None).motivos == ["sin_mes"]

    def test_dias_no_crecientes_toma_el_primero(self):
        r = dias_trabajo(s("30 Y 1"), 2026, 4)
        assert r.dias == [30] and "dias_no_crecientes" in r.motivos


class TestDocumentos:
    def _n(self, texto):
        return [(d.numero, d.tipo, d.motivos) for d in documentos.leer_documentos(texto)]

    def test_factura_con_espacio(self):
        assert self._n("ZEO 96") == [("ZEO96", "FACTURA", [])]

    def test_varias_en_una_celda(self):
        assert [x[0] for x in self._n("ZEO89,90,91,92")] == ["ZEO89", "ZEO90", "ZEO91", "ZEO92"]
        assert [x[0] for x in self._n("ZEO143-144")] == ["ZEO143", "ZEO144"]

    def test_cuentas_de_cobro(self):
        assert self._n("CC OO1") == [("CC001", "CUENTA_COBRO", ["letra_o_por_cero"])]
        assert self._n("CC07") == [("CC007", "CUENTA_COBRO", ["prefijo_irregular"])]
        assert self._n("C003") == [("CC003", "CUENTA_COBRO", ["prefijo_irregular"])]

    def test_prefijo_irregular_de_factura_y_no_reconocido(self):
        assert self._n("ZO94") == [("ZEO94", "FACTURA", ["prefijo_irregular"])]
        assert self._n("PENDIENTE")[0][1] is None


class TestCatalogo:
    @pytest.mark.parametrize(
        "texto,codigo",
        [
            ("BC", "BC"),
            ("B/C", "BC"),
            ("BAN/COLOMBIA", "BC"),
            ("Bancolombia", "BC"),
            ("DEBITO", "BC"),
            ("RAPPY", "RAPPI"),
        ],
    )
    def test_cuentas(self, texto, codigo):
        assert catalogo.cuenta(s(texto)) == (codigo, [])

    def test_fecha_en_columna_cuenta(self):
        assert catalogo.cuenta({"v": "2026-01-01", "t": "d"}) == (None, ["fecha_en_columna_cuenta"])

    def test_categorias_del_concepto(self):
        assert catalogo.categorias("Asist + transporte y POST") == ["TRANSP", "ASIST", "POSTPRO"]


class TestRetenciones:
    FTE, ICA = Decimal("0.04"), Decimal("0.00966")

    def test_recaudo_con_fuente_e_ica_al_peso(self):
        r = retenciones.explicar_recaudo(Decimal("1190000"), Decimal("1140340"), Decimal("1000000"), self.FTE, self.ICA)
        assert r == ("fuente_e_ica", Decimal("40000.00"), Decimal("9660"))

    def test_recaudo_solo_ica_y_redondeo(self):
        r = retenciones.explicar_recaudo(Decimal("1190000"), Decimal("1180341"), Decimal("1000000"), self.FTE, self.ICA)
        assert r is not None and r[0] == "solo_ica" and r[1] + r[2] == Decimal("9659")

    def test_diferencia_no_explicada_no_inventa(self):
        assert (
            retenciones.explicar_recaudo(Decimal("1190000"), Decimal("1100000"), Decimal("1000000"), self.FTE, self.ICA)
            is None
        )

    def test_pago_a_proveedor(self):
        r = retenciones.conciliar_pago([Decimal("300000"), Decimal("200000")], Decimal("475170"), self.FTE, self.ICA)
        assert r[0] == "fuente_e_ica"
        assert sum(p[0] for p in r[1]) == Decimal("475170")
        assert all(sum(p) == c for p, c in zip(r[1], [300000, 200000], strict=True))

    def test_pago_exacto_y_sin_cuadre(self):
        assert retenciones.conciliar_pago([Decimal("500")], Decimal("500"), self.FTE, self.ICA)[0] == "sin_retenciones"
        assert retenciones.conciliar_pago([Decimal("500000")], Decimal("400000"), self.FTE, self.ICA) is None


class TestEnlace:
    def h(self, mes, dias, clientes, palabras):
        return enlace.Huella(mes, frozenset(dias), frozenset(clientes), frozenset(palabras))

    def test_unico(self):
        costo = self.h(1, {5}, {"ALFA"}, {"ALFA", "FOTOS"})
        trabajos = {"a": self.h(1, {5}, {"ALFA"}, {"ALFA", "FOTOS"}), "b": self.h(1, {6}, {"ALFA"}, {"ALFA"})}
        assert enlace.elegir(costo, trabajos) == ("UNICO", ["a"], 6)

    def test_empate_es_ambiguo_y_bajo_umbral_sin_trabajo(self):
        costo = self.h(1, {5}, {"ALFA"}, set())
        trabajos = {"a": self.h(1, {5}, {"ALFA"}, set()), "b": self.h(1, {5}, {"ALFA"}, set())}
        assert enlace.elegir(costo, trabajos)[0] == "AMBIGUO"
        assert enlace.elegir(self.h(1, {5}, {"X"}, set()), trabajos)[0] == "SIN_TRABAJO"

    def test_otro_mes_no_cuenta(self):
        assert enlace.puntaje(self.h(2, {5}, {"ALFA"}, {"A"}), self.h(1, {5}, {"ALFA"}, {"A"})) == 0
