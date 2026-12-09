"""Reglas de vencimiento comunes a lo que se cobra (cartera) y lo que se paga (proveedores). Un solo lugar (T-40).

- Días: positivo = días de mora; cero = vence hoy; negativo = días que faltan.
- Estado: PAGADO (saldo 0), VENCIDO, POR_VENCER (vence dentro de `DIAS_POR_VENCER`), AL_DIA, SIN_FECHA.
- Rango de mora (edades de cartera, E6-2): AL_DIA, 1_30, 31_60, 61_90, MAS_90.
"""

import datetime
from decimal import Decimal

# Umbral de "vence pronto": 7 días antes (D-19, confirmado por el cliente). Cambiar solo aquí.
DIAS_POR_VENCER = 7


class EstadoPago:
    PAGADO = "PAGADO"
    VENCIDO = "VENCIDO"
    POR_VENCER = "POR_VENCER"
    AL_DIA = "AL_DIA"
    SIN_FECHA = "SIN_FECHA"

    TODOS = (VENCIDO, POR_VENCER, AL_DIA, SIN_FECHA, PAGADO)


# (código, etiqueta, desde, hasta) en días de mora; AL_DIA = no vencido (incluye sin fecha).
RANGOS_MORA = (
    ("AL_DIA", "Al día", None, 0),
    ("1_30", "1 a 30 días", 1, 30),
    ("31_60", "31 a 60 días", 31, 60),
    ("61_90", "61 a 90 días", 61, 90),
    ("MAS_90", "Más de 90 días", 91, None),
)
CODIGOS_RANGO = tuple(r[0] for r in RANGOS_MORA)


def dias_de_mora(vencimiento: datetime.date | None, hoy: datetime.date) -> int | None:
    """Días desde el vencimiento: >0 mora, 0 hoy, <0 faltan. None si no hay fecha."""
    return None if vencimiento is None else (hoy - vencimiento).days


def estado_vencimiento(saldo: Decimal, vencimiento: datetime.date | None, hoy: datetime.date) -> str:
    if saldo <= 0:
        return EstadoPago.PAGADO
    if vencimiento is None:
        return EstadoPago.SIN_FECHA
    if vencimiento < hoy:
        return EstadoPago.VENCIDO
    if (vencimiento - hoy).days <= DIAS_POR_VENCER:
        return EstadoPago.POR_VENCER
    return EstadoPago.AL_DIA


def rango_mora(dias: int | None) -> str:
    if dias is None or dias <= 0:
        return "AL_DIA"
    for codigo, _etiqueta, desde, hasta in RANGOS_MORA[1:]:
        if dias >= desde and (hasta is None or dias <= hasta):
            return codigo
    return "MAS_90"
