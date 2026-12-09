"""Capa cruda y perfiles de hoja."""

import pytest

from apps.migracion import perfiles as P
from apps.migracion.extraccion import ErrorExtraccion, registrar_archivo, sha256_de
from apps.migracion.models import ArchivoFuente, FilaCruda
from apps.migracion.transformacion import ErrorTransformacion, transformar

from .conftest import CORTE
from .libros import libro_zeo

pytestmark = pytest.mark.django_db


def test_copia_exacta_sin_tocar_el_original(libros, datos_etl):
    antes = sha256_de(libros["CG_ZEO"])
    archivo, nuevo = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    assert nuevo and sha256_de(libros["CG_ZEO"]) == antes == archivo.sha256
    copia = datos_etl / "originales" / f"{antes}.xlsx"
    assert copia.is_file() and sha256_de(copia) == antes
    assert "2026 GENERAL" in archivo.hojas and "PROV" in archivo.hojas


def test_mismo_archivo_dos_veces_no_hace_nada(libros):
    a, _ = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    filas = FilaCruda.objects.count()
    b, nuevo = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    assert a == b and not nuevo and FilaCruda.objects.count() == filas


def test_guarda_valor_formula_y_tipo(libros):
    archivo, _ = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    fila4 = FilaCruda.objects.get(archivo=archivo, hoja="2026 GENERAL", fila=4)
    assert fila4.celdas["D"] == {"v": "1000000", "t": "n"}
    assert fila4.celdas["J"]["t"] == "d" and fila4.celdas["J"]["v"].startswith("2026-01-06")
    total = FilaCruda.objects.get(archivo=archivo, hoja="2026 GENERAL", fila=9)
    assert total.celdas["D"]["f"] == "=SUM(D4:D8)"
    assert fila4.origen == "CG_ZEO|2026 GENERAL|4"


def test_archivo_prohibido(tmp_path):
    prohibido = tmp_path / "Proveedores.xlsx"
    prohibido.write_bytes(b"no se lee")
    with pytest.raises(ErrorExtraccion, match="D-35"):
        registrar_archivo(prohibido, "CG_ZEO")
    assert not ArchivoFuente.objects.exists()


def test_codigo_desconocido(libros):
    with pytest.raises(ErrorExtraccion, match="Código desconocido"):
        registrar_archivo(libros["CG_ZEO"], "OTRO")


def test_perfil_clasifica_filas(libros):
    archivo, _ = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    filas = list(FilaCruda.objects.filter(archivo=archivo, hoja="2026 GENERAL"))
    tipos = {fp.fila.fila: (fp.tipo, fp.mes) for fp in P.recorrer(P.GENERAL_ZEO, filas)}
    assert tipos[3] == ("MES", 1)
    assert tipos[4] == ("DATO", 1)
    assert tipos[9][0] == "TOTAL"
    assert tipos[11] == ("DATO", 2)
    assert tipos[12][0] == "TOTAL" and tipos[13][0] == "BAJO_TOTAL_ANIO"


def test_perfil_prov_columna_sin_encabezado_y_bloques(libros):
    archivo, _ = registrar_archivo(libros["CG_ZEO"], "CG_ZEO")
    filas = list(FilaCruda.objects.filter(archivo=archivo, hoja="PROV"))
    clasif = {fp.fila.fila: fp for fp in P.recorrer(P.PROV, filas)}
    assert clasif[4].texto("fecha") == "5" and clasif[4].texto("proveedor") == "PROVEEDOR UNO"
    assert clasif[9].tipo == "TOTAL" and clasif[10].tipo == "BLOQUE" and clasif[11].tipo == "BLOQUE"


def test_encabezado_que_falta_detiene_la_hoja(tmp_path):
    registrar_archivo(libro_zeo(tmp_path / "otro.xlsx", sin_encabezado_neto=True), "CG_ZEO")
    with pytest.raises(ErrorTransformacion, match="VT NETO"):
        transformar(fecha_corte=CORTE)
