"""Retenciones que explican diferencias de dinero (R-P3 y R-G2, aprobadas como provisionales en D-36).

Solo se aceptan si la diferencia coincide AL PESO (±1) con una combinación de las tarifas vigentes que se pasan como
argumento (salen de ParametroTributario; aquí no hay porcentajes escritos). Si no coincide, no se inventa nada.
"""

from decimal import Decimal

from .numeros import redondear

CERO = Decimal("0.00")
TOLERANCIA = Decimal("1")


def explicar_recaudo(
    total: Decimal, recibido: Decimal, neto: Decimal, pct_fte: Decimal, pct_ica: Decimal
) -> tuple[str, Decimal, Decimal] | None:
    """R-P3: ¿la diferencia total − recibido son retenciones? → (combinación, rte_fte, rte_ica) o None.

    Combinaciones: ninguna, solo ICA, fuente + ICA (sobre el neto). El ±1 peso de redondeo se absorbe en la ICA para
    que recibido + retenciones = total exacto.
    """
    diferencia = total - recibido
    if diferencia == 0:
        return "ninguna", CERO, CERO
    if diferencia < 0:
        return None
    ica = redondear(neto * pct_ica)
    fte = redondear(neto * pct_fte)
    for nombre, rf, ri in (("solo_ica", CERO, ica), ("fuente_e_ica", fte, ica)):
        if abs(rf + ri - diferencia) <= TOLERANCIA and diferencia - rf >= 0:
            return nombre, rf, diferencia - rf
    return None


def conciliar_pago(
    costos: list[Decimal], egreso: Decimal, pct_fte: Decimal, pct_ica: Decimal
) -> tuple[str, list[tuple[Decimal, Decimal, Decimal]]] | None:
    """R-G2: ¿un egreso paga exactamente este grupo de costos? → (combinación, [(dinero, rte_fte, rte_ica)]) o None.

    Cuadra si egreso = Σ costos (exacto), = Σ − ICA, o = Σ − fuente − ICA; las retenciones se calculan por costo y
    el ±1 peso de redondeo se absorbe en la ICA del último costo.
    """
    if not costos or egreso <= 0:
        return None
    if sum(costos, CERO) == egreso:
        return "sin_retenciones", [(c, CERO, CERO) for c in costos]
    for nombre, con_fte in (("solo_ica", False), ("fuente_e_ica", True)):
        partes = []
        for c in costos:
            rf = redondear(c * pct_fte) if con_fte else CERO
            ri = redondear(c * pct_ica)
            partes.append([c - rf - ri, rf, ri])
        diferencia = sum((p[0] for p in partes), CERO) - egreso
        if abs(diferencia) <= TOLERANCIA:
            ultimo = partes[-1]
            ultimo[0] -= diferencia
            ultimo[2] += diferencia
            if ultimo[2] >= 0 and all(p[0] > 0 for p in partes):
                return nombre, [tuple(p) for p in partes]
    return None
