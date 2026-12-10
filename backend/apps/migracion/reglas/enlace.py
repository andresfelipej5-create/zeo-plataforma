"""Enlace de un costo de PROV con su trabajo de 2026 GENERAL (R-L1)."""

from dataclasses import dataclass

UMBRAL = 4
COMPLETO = 6


@dataclass(frozen=True)
class Huella:
    """Lo que se compara de un costo o de un trabajo."""

    mes: int | None
    dias: frozenset[int]
    clientes: frozenset[str]  # textos normalizados del cliente (y su destino homologado, si hay)
    palabras: frozenset[str]


def puntaje(costo: Huella, trabajo: Huella) -> int:
    """Mismo día (2) + mismo cliente (2) + palabras en común (hasta 2). Solo se comparan trabajos del mismo mes."""
    if costo.mes is None or costo.mes != trabajo.mes:
        return 0
    p = 2 if costo.dias & trabajo.dias else 0
    p += 2 if costo.clientes & trabajo.clientes else 0
    p += min(2, len(costo.palabras & trabajo.palabras))
    return p


def elegir(costo: Huella, trabajos: dict[str, Huella]) -> tuple[str, list[str], int]:
    """→ (resultado, claves, puntaje). UNICO: un mejor con puntaje ≥ 4; AMBIGUO: empate en el mejor;
    SIN_TRABAJO: ninguno llega a 4. Nunca se elige al azar."""
    puntos = {clave: puntaje(costo, h) for clave, h in trabajos.items()}
    mejor = max(puntos.values(), default=0)
    if mejor < UMBRAL:
        return "SIN_TRABAJO", [], mejor
    ganadores = sorted(k for k, v in puntos.items() if v == mejor)
    return ("UNICO" if len(ganadores) == 1 else "AMBIGUO"), ganadores, mejor
