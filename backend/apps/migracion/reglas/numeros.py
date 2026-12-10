"""Dinero (R-N). El dinero es siempre Decimal; vacío ("no se sabe") y 0 ("cero escrito") son distintos (R-N6)."""

import re
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

CENTAVO = Decimal("0.01")
# Por debajo de esto la diferencia es ruido de la representación decimal de Excel (1140340.0000000002), no un dato.
RUIDO = Decimal("0.000001")


def redondear(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


def leer_dinero(celda) -> tuple[Decimal | None, list[str]]:
    """Valor en pesos de una celda y sus motivos.

    - R-N1: número → Decimal exacto del texto guardado y redondeo a centavos; `valor_redondeado` si el valor traía
      fracciones de centavo (p. ej. netos calculados × 1,04966). El ruido de decimales de Excel no se marca.
    - R-N2: texto con un patrón inequívoco ('4.682.000', '$ 1.250.000', '1.250.000,50', '1250000') → `valor_texto`;
      si es ambiguo ('1.250', '1,250') → vacío + `valor_ilegible`.
    - R-N3: error de Excel → vacío + `formula_con_error`.
    - R-N7: negativo → se conserva + `valor_negativo`.
    """
    if not celda or str(celda.get("v", "")).strip() == "":
        return None, []
    tipo, crudo = celda.get("t"), str(celda["v"]).strip()
    if tipo == "e":
        return None, ["formula_con_error"]
    if tipo == "d":
        return None, ["fecha_en_columna_de_valor"]
    if tipo == "b":
        return None, ["valor_ilegible"]
    motivos: list[str] = []
    if tipo == "n":
        try:
            exacto = Decimal(crudo)
        except InvalidOperation:
            return None, ["valor_ilegible"]
    else:
        exacto = _texto_a_decimal(crudo)
        if exacto is None:
            return None, ["valor_ilegible"]
        motivos.append("valor_texto")
    valor = redondear(exacto)
    if abs(valor - exacto) > RUIDO:
        motivos.append("valor_redondeado")
    if valor < 0:
        motivos.append("valor_negativo")
    return valor, motivos


def _texto_a_decimal(crudo: str) -> Decimal | None:
    s = crudo.replace("$", "").replace(" ", "").replace(" ", "")
    negativo = s.startswith("-")
    s = s.lstrip("-")
    if re.fullmatch(r"\d+", s):
        numero = s
    elif re.fullmatch(r"\d{1,3}(\.\d{3}){2,}(,\d{1,2})?", s) or re.fullmatch(r"\d{1,3}\.\d{3},\d{1,2}", s):
        numero = s.replace(".", "").replace(",", ".")
    elif re.fullmatch(r"\d+,\d{1,2}", s):
        numero = s.replace(",", ".")
    else:
        return None  # '1.250' o '1,250' pueden ser mil doscientos cincuenta o uno coma veinticinco
    return Decimal(("-" if negativo else "") + numero)


def es_suma(celda) -> bool:
    """La celda tiene una fórmula de suma (R-N5: un subtotal dentro de una fila de datos no es un dato)."""
    return bool(celda and str(celda.get("f") or "").upper().startswith(("=SUM(", "=SUMA(")))
