"""Texto y terceros (R-T0, R-T2)."""

import re
import unicodedata

PALABRAS_VACIAS = {"SAS", "S.A.S", "LTDA", "DIAS", "DIA", "LOOK", "BOOK", "LOS", "LAS", "DEL", "CON", "PARA", "POR"}


def texto(celda) -> str:
    """Valor de una celda como texto limpio ('' si está vacía)."""
    if not celda:
        return ""
    return " ".join(str(celda.get("v", "")).split())


def normalizar(valor: str) -> str:
    """R-T0, solo para COMPARAR: mayúsculas, sin tildes (la Ñ se conserva), espacios simples y sin puntuación al
    inicio y al final. El texto original se guarda aparte."""
    s = (valor or "").upper().replace("Ñ", "\0")
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).replace("\0", "Ñ")
    s = " ".join(s.split())
    return re.sub(r"^[\W_]+|[\W_]+$", "", s)


def partes_tercero(valor: str) -> tuple[str, str]:
    """R-T2: 'X (Y)', 'X(Y)' o 'X/Y' → (X, Y). Solo PROPONE: cuál es el cliente y cuál la referencia lo decide la
    homologación (hay casos invertidos)."""
    s = " ".join((valor or "").split())
    m = re.fullmatch(r"(.+?)\s*\((.+)\)\s*", s)
    if m:
        return m[1].strip(), m[2].strip()
    if "/" in s:
        principal, _, resto = s.partition("/")
        return principal.strip(), resto.strip()
    return s, ""


def palabras(*valores: str) -> set[str]:
    """Palabras de 3 o más letras para comparar conceptos (R-L1)."""
    resultado: set[str] = set()
    for v in valores:
        resultado |= {p for p in re.split(r"[^A-Z0-9Ñ]+", normalizar(v)) if len(p) >= 3}
    return resultado - PALABRAS_VACIAS
