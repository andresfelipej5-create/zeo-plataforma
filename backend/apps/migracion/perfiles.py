"""Perfiles de hoja (ETL_ARCHITECTURE.md §5, R-S): dónde está cada columna y qué filas son datos.

Las columnas se ubican por el TEXTO del encabezado, no por la letra; si un encabezado no está, la hoja no se procesa
(R-S6). Las columnas sin encabezado en el Excel (el día en PROV y EGRESOS) se ubican relativas a otra.
"""

from collections.abc import Iterable
from dataclasses import dataclass, field

from openpyxl.utils import column_index_from_string, get_column_letter

from .reglas.fechas import mes_de_titulo
from .reglas.numeros import es_suma
from .reglas.texto import normalizar, texto


class ErrorPerfil(Exception):
    """La hoja no tiene la forma esperada."""


@dataclass(frozen=True)
class Columna:
    campo: str
    encabezados: tuple[str, ...] = ()
    obligatoria: bool = True
    relativa: tuple[str, int] | None = None  # (campo de referencia, desplazamiento)


@dataclass(frozen=True)
class Perfil:
    clave: str
    archivo: str
    hoja: str
    columnas: tuple[Columna, ...]
    campos_texto: tuple[str, ...]  # si todos están vacíos, la fila no es un registro (R-S4 / R-S2)
    con_bloques: bool = False  # PROV: debajo de los datos vienen bloques por proveedor (Q-06)


@dataclass
class FilaPerfil:
    fila: object  # FilaCruda
    tipo: str  # DATO, MES, TOTAL, BAJO_TOTAL_ANIO, BLOQUE, VACIA
    mes: int | None
    valores: dict = field(default_factory=dict)  # campo → celda
    fuera: dict = field(default_factory=dict)  # letra → celda (R-S5)

    def texto(self, campo: str) -> str:
        return texto(self.valores.get(campo))


DESGLOSE = (
    Columna("d_TRANSP", ("TRANSP",)),
    Columna("d_ASIST", ("ASIST",)),
    Columna("d_EQPO", ("EQPO", "EQUIPO")),
    Columna("d_POSTPRO", ("POST PRO",)),
    Columna("d_FOTOS", ("FOTOS",)),
    Columna("d_VIDEO", ("VIDEO",)),
)
_BASE_ZEO = (
    Columna("fecha", ("FECHA TRABAJO",)),
    Columna("cliente", ("CLIENTE/REFERENCIA",)),
    Columna("concepto", ("CONCEPTO",)),
    Columna("neto", ("VT NETO",)),
    Columna("doc", ("NO FAC", "NO FAC / NO CC", "NO CC/FAC")),
    Columna("factura", ("V FAC", "V FACT")),
    Columna("recibido", ("V RECIBIDO",)),
    Columna("iva", ("IVA",)),
    Columna("cuenta", ("ING PAGO",)),
    Columna("rad", ("FECHA RAD",)),
    Columna("pag", ("FECHA PAG",)),
    *DESGLOSE,
    Columna("notas", ("NOTAS",)),
)
TEXTO_GENERAL = ("cliente", "concepto", "doc")

GENERAL_ZEO = Perfil("GENERAL_ZEO", "CG_ZEO", "2026 GENERAL", _BASE_ZEO, TEXTO_GENERAL)
INGRESOS = Perfil("INGRESOS", "CG_ZEO", "INGRESOS MES", _BASE_ZEO, TEXTO_GENERAL)
CONTROL_IVA = Perfil(
    "CONTROL_IVA",
    "CG_ZEO",
    "CONTROL IVA",
    (
        Columna("fecha", ("FECHA FACT",)),
        Columna("cliente", ("CLIENTE/REFERENCIA",)),
        Columna("concepto", ("CONCEPTO",)),
        Columna("neto", ("VT NETO",)),
        Columna("doc", ("NO CC/FAC", "NO FAC")),
        Columna("iva", ("IVA",)),
        Columna("cuenta", ("ING PAGO",)),
        Columna("rad", ("FECHA RAD",)),
        Columna("notas", ("NOTAS",)),
    ),
    TEXTO_GENERAL,
)
GENERAL_JB = Perfil(
    "GENERAL_JB",
    "CG_JB",
    "2026 GENERAL",
    (
        Columna("fecha", ("FECHA TRABAJO",)),
        Columna("cliente", ("CLIENTE/REFERENCIA",)),
        Columna("concepto", ("CONCEPTO",)),
        Columna("neto", ("VALOR TOTAL",)),
        Columna("doc", ("NO CC",)),
        Columna("recibido", ("VALOR RECIBIDO",)),
        Columna("rad", ("FECHA RAD",)),
        Columna("pag", ("FECHA PAG",)),
        *DESGLOSE,
        Columna("notas", ("NOTAS",)),
    ),
    TEXTO_GENERAL,
)
PROV = Perfil(
    "PROV",
    "CG_ZEO",
    "PROV",
    (
        Columna("fecha", relativa=("cliente", -1)),
        Columna("cliente", ("CLIENTE/REFERENCIA",)),
        Columna("concepto", ("CONCEPTO",)),
        Columna("proveedor", ("PROVEEDOR",)),
        Columna("valor", ("V/TOTAL",)),
        Columna("doc", ("NO CC/FAC",)),
        Columna("pag", ("FECHA PAGO",)),
        *DESGLOSE,
        Columna("notas", ("NOTAS",)),
    ),
    ("cliente", "concepto", "proveedor"),
    con_bloques=True,
)
EGRESOS = Perfil(
    "EGRESOS",
    "CG_ZEO",
    "EGRESOS MES",
    (
        Columna("dia", relativa=("concepto", -1)),
        Columna("concepto", ("CONCEPTO",)),
        Columna("tercero", ("PROVEEDOR",)),
        Columna("valor", ("V/TOTAL",)),
        Columna("medio", ("MEDIO DE PAGO",)),
        Columna("notas", ("NOTAS",)),
    ),
    ("concepto", "tercero"),
)
PERFILES = {p.clave: p for p in (GENERAL_ZEO, INGRESOS, CONTROL_IVA, GENERAL_JB, PROV, EGRESOS)}

TOTALES = {"TOTAL MES", "TOTAL TODO", "TOTAL"}
TOTAL_ANIO = {"TOTAL AÑO", "TOTAL ANO"}
FILAS_ENCABEZADO = 6


def ubicar(perfil: Perfil, filas: list) -> tuple[int, dict[str, str]]:
    """Fila del encabezado y letra de cada campo. Falla con el nombre del encabezado que falta (R-S6)."""
    directas = [c for c in perfil.columnas if not c.relativa]
    for fila in filas[:FILAS_ENCABEZADO]:
        textos = {letra: normalizar(texto(c)) for letra, c in fila.celdas.items()}
        mapa: dict[str, str] = {}
        for col in directas:
            letra = next((col_l for col_l, t in textos.items() if t in col.encabezados), None)
            if letra:
                mapa[col.campo] = letra
        faltan = [c for c in directas if c.obligatoria and c.campo not in mapa]
        if len(faltan) <= len(directas) // 2:  # esta es la fila del encabezado
            if faltan:
                raise ErrorPerfil(f"Encabezado no encontrado en «{perfil.hoja}»: {faltan[0].encabezados[0]}")
            for col in perfil.columnas:
                if col.relativa:
                    ref, desplazamiento = col.relativa
                    indice = column_index_from_string(mapa[ref]) + desplazamiento
                    if indice < 1:
                        raise ErrorPerfil(f"No hay columna para «{col.campo}» en «{perfil.hoja}».")
                    mapa[col.campo] = get_column_letter(indice)
            return fila.fila, mapa
    raise ErrorPerfil(f"Encabezado no encontrado en «{perfil.hoja}»: {directas[0].encabezados[0]}")


def recorrer(perfil: Perfil, filas: Iterable) -> list[FilaPerfil]:
    """Clasifica cada fila de la hoja (R-S1 a R-S5)."""
    filas = sorted(filas, key=lambda f: f.fila)
    if not filas:
        raise ErrorPerfil(f"La hoja «{perfil.hoja}» no tiene filas.")
    n_encabezado, mapa = ubicar(perfil, filas)
    por_letra = {letra: campo for campo, letra in mapa.items()}
    encabezado = next(f for f in filas if f.fila == n_encabezado)
    con_titulo = {letra for letra, c in encabezado.celdas.items() if texto(c)}
    primera = min(mapa.values(), key=column_index_from_string)
    resultado, mes, bajo_total, en_bloques = [], None, False, False
    for fila in filas:
        if fila.fila <= n_encabezado:
            continue
        valores = {por_letra[letra]: c for letra, c in fila.celdas.items() if letra in por_letra}
        fuera = {
            letra: c
            for letra, c in fila.celdas.items()
            if letra not in por_letra and letra not in con_titulo and texto(c)
        }
        textos = {normalizar(texto(c)) for c in fila.celdas.values()}
        fp = FilaPerfil(fila, "DATO", mes, valores, fuera)
        sin_texto = not any(texto(valores.get(c)) for c in perfil.campos_texto)
        mes_titulo = mes_de_titulo(texto(fila.celdas.get(primera)))
        if bajo_total:
            fp.tipo = "BAJO_TOTAL_ANIO"
        elif en_bloques:
            fp.tipo = "BLOQUE"
        elif textos & TOTAL_ANIO:
            fp.tipo, bajo_total = "TOTAL", True
        elif mes_titulo and sin_texto:
            mes = fp.mes = mes_titulo
            fp.tipo = "MES"
        elif textos & TOTALES or (sin_texto and any(es_suma(c) for c in fila.celdas.values())):
            fp.tipo = "TOTAL"
        elif perfil.con_bloques and _es_inicio_de_bloque(fp, primera, fila):
            fp.tipo, en_bloques = "BLOQUE", True
        elif sin_texto and not any(texto(c) for c in valores.values()):
            fp.tipo = "VACIA"
        resultado.append(fp)
    return resultado


def _es_inicio_de_bloque(fp: FilaPerfil, primera: str, fila) -> bool:
    """PROV (Q-06): los datos terminan donde empieza el primer bloque por proveedor: una fila con un título en la
    primera columna (que no es un día ni un mes) y sin cliente, proveedor ni valor; o el encabezado repetido."""
    titulo = normalizar(texto(fila.celdas.get(primera)))
    if titulo == "FECHA TRABAJO" or "FECHA TRABAJO" in {normalizar(texto(c)) for c in fila.celdas.values()}:
        return True
    if not titulo or titulo[0].isdigit() or mes_de_titulo(titulo):
        return False
    return not any(fp.texto(c) for c in ("cliente", "proveedor", "valor"))
