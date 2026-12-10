"""Números de factura y cuenta de cobro (R-D1 a R-D4)."""

import re
from dataclasses import dataclass, field

from .texto import normalizar

FACTURA, CUENTA_COBRO = "FACTURA", "CUENTA_COBRO"


@dataclass
class NumeroDocumento:
    numero: str
    tipo: str | None
    motivos: list[str] = field(default_factory=list)


def leer_documentos(valor: str) -> list[NumeroDocumento]:
    """'ZEO 96' → ZEO96; 'ZEO89,90,91,92' y 'ZEO143-144' → varios (R-D4); 'CC OO1' → CC001; prefijos irregulares
    ('ZO94', 'C003') y cuentas de cobro con menos de tres cifras ('CC07') → se proponen con `prefijo_irregular`."""
    s = normalizar(valor).replace(" ", "")
    if not s:
        return []
    base: list[str] = []
    if re.fullmatch(r"(CC|C)[O0-9]+", s) and "O" in s[2:]:
        s = s[:2] + s[2:].replace("O", "0")
        base.append("letra_o_por_cero")
    m = re.fullmatch(r"(ZEO|ZO|Z)(\d+)((?:[,;]\d+)+|-\d+)?", s)
    if m:
        motivos = base + ([] if m[1] == "ZEO" else ["prefijo_irregular"])
        numeros = [int(m[2])]
        if m[3] and m[3].startswith("-"):
            fin = int(m[3][1:])
            if fin <= numeros[0] or fin - numeros[0] > 20:
                return [NumeroDocumento(s, None, base + ["numero_no_reconocido"])]
            numeros = list(range(numeros[0], fin + 1))
        elif m[3]:
            numeros += [int(x) for x in re.split(r"[,;]", m[3]) if x]
        varios = ["varios_documentos_en_una_celda"] if len(numeros) > 1 else []
        return [NumeroDocumento(f"ZEO{n}", FACTURA, motivos + varios) for n in numeros]
    m = re.fullmatch(r"(CC|C)(\d+)", s)
    if m:
        motivos = list(base)
        if m[1] == "C" or len(m[2]) < 3:
            motivos.append("prefijo_irregular")
        return [NumeroDocumento(f"CC{int(m[2]):03d}", CUENTA_COBRO, motivos)]
    return [NumeroDocumento(s, None, base + ["numero_no_reconocido"])]
