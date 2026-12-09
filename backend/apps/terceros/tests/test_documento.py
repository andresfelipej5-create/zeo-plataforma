"""Reglas del documento de identidad (funciones puras, sin base de datos)."""

import pytest

from apps.terceros.services import (
    DocumentoInvalido,
    calcular_dv_nit,
    normalizar_documento,
    normalizar_nombre,
    validar_documento,
)


@pytest.mark.parametrize(
    ("nit", "dv"),
    [
        ("901900431", "1"),  # NIT de ZËO SAS (público, encabezado de la cotización)
        ("800197268", "4"),  # NIT de la DIAN (público)
        ("1", "8"),  # 1×3 = 3 → 11 − 3 = 8
        ("4", "1"),  # 4×3 = 12 → residuo 1 → DV 1 (caso residuo 0/1)
    ],
)
def test_calcular_dv_nit(nit, dv):
    assert calcular_dv_nit(nit) == dv


def test_normalizar_documento_quita_puntos_y_guiones():
    assert normalizar_documento("NIT", " 901.900.431 ") == "901900431"
    assert normalizar_documento("CC", "1-020-304") == "1020304"
    assert normalizar_documento("PA", "ab 12-34") == "AB1234"


def test_normalizar_nombre_quita_espacios_sobrantes():
    assert normalizar_nombre("  Fusion   Films ") == "Fusion Films"


def test_validar_documento_vacio_es_valido():
    assert validar_documento("", "", "") == ("", "")


def test_validar_nit_sin_dv_lo_calcula():
    assert validar_documento("NIT", "901.900.431", "") == ("901900431", "1")


def test_validar_nit_con_dv_incorrecto_falla():
    with pytest.raises(DocumentoInvalido) as error:
        validar_documento("NIT", "901900431", "7")
    assert error.value.campo == "digito_verificacion"
    assert "debería ser 1" in error.value.mensaje


def test_validar_numero_sin_tipo_falla():
    with pytest.raises(DocumentoInvalido) as error:
        validar_documento("", "123", "")
    assert error.value.campo == "tipo_documento"


def test_validar_cedula_con_letras_falla():
    with pytest.raises(DocumentoInvalido) as error:
        validar_documento("CC", "12A45", "")
    assert error.value.campo == "numero_documento"


def test_validar_dv_en_cedula_falla():
    with pytest.raises(DocumentoInvalido) as error:
        validar_documento("CC", "1020304", "5")
    assert error.value.campo == "digito_verificacion"
