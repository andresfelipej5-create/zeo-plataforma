"""Cuentas bancarias (R-C1) y categorías de concepto (R-K1). Devuelven códigos de los catálogos de la plataforma."""

from .texto import normalizar

# R-C1 y D-14. Clave: texto sin espacios ni signos.
CUENTAS = {"BC": "BC", "BANCOLOMBIA": "BC", "BANCOLOMIBIA": "BC", "DEBITO": "BC", "RAPPI": "RAPPI", "RAPPY": "RAPPI"}

# R-K1: palabra en el concepto → código de CategoriaConcepto (en este orden).
PALABRAS_CATEGORIA = [
    ("TRANSP", "TRANSP"),
    ("ASIST", "ASIST"),
    ("ASST", "ASIST"),
    ("EQPO", "EQPO"),
    ("EQUIPO", "EQPO"),
    ("POST", "POSTPRO"),
    ("FOTO", "FOTOS"),
    ("VIDEO", "VIDEO"),
    ("ESPACIO", "ESPACIO"),
]

# Columnas de desglose de las hojas (encabezado normalizado → código).
COLUMNAS_DESGLOSE = {
    "TRANSP": "TRANSP",
    "ASIST": "ASIST",
    "EQPO": "EQPO",
    "EQUIPO": "EQPO",
    "POST PRO": "POSTPRO",
    "FOTOS": "FOTOS",
    "VIDEO": "VIDEO",
}


def cuenta(celda) -> tuple[str | None, list[str]]:
    """'BC', 'B/C', 'BAN/COLOMBIA', 'Bancolombia', 'DEBITO' → BC; 'RAPPI', 'RAPPY' → RAPPI. Una fecha donde va la
    cuenta → vacía + `fecha_en_columna_cuenta`."""
    if not celda or str(celda.get("v", "")).strip() == "":
        return None, []
    if celda.get("t") == "d":
        return None, ["fecha_en_columna_cuenta"]
    clave = "".join(c for c in normalizar(str(celda["v"])) if c.isalnum())
    if clave in CUENTAS:
        return CUENTAS[clave], []
    return None, ["cuenta_no_reconocida"]


def categorias(concepto: str) -> list[str]:
    """Códigos de categoría que aparecen en el concepto, sin repetir y en el orden de la tabla."""
    t = normalizar(concepto)
    vistos: list[str] = []
    for palabra, codigo in PALABRAS_CATEGORIA:
        if palabra in t and codigo not in vistos:
            vistos.append(codigo)
    return vistos
