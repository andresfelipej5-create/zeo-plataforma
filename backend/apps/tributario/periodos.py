"""Periodos legales (los que fija la ley para declarar) y rangos de análisis (los filtros de la pantalla).

Los filtros de análisis nunca cambian la periodicidad legal: un análisis de «últimos 3 meses» muestra cifras de esos
meses, pero el IVA estimado por pagar siempre se calcula por periodo legal completo (bimestre o cuatrimestre).
"""

import calendar
import datetime
from dataclasses import dataclass

from .models import Periodicidad

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
         "noviembre", "diciembre"]  # fmt: skip
MESES_POR_PERIODO = {
    Periodicidad.MENSUAL: 1,
    Periodicidad.BIMESTRAL: 2,
    Periodicidad.CUATRIMESTRAL: 4,
    Periodicidad.ANUAL: 12,
}


@dataclass(frozen=True)
class Periodo:
    inicio: datetime.date
    fin: datetime.date
    periodicidad: str

    @property
    def nombre(self) -> str:
        if self.periodicidad == Periodicidad.ANUAL:
            return f"Año {self.inicio.year}"
        if self.periodicidad == Periodicidad.MENSUAL:
            return f"{MESES[self.inicio.month - 1].capitalize()} {self.inicio.year}"
        return f"{MESES[self.inicio.month - 1].capitalize()}-{MESES[self.fin.month - 1]} {self.inicio.year}"

    @property
    def clave(self) -> str:
        return f"{self.inicio:%Y-%m}_{self.fin:%Y-%m}"

    def contiene(self, fecha: datetime.date) -> bool:
        return self.inicio <= fecha <= self.fin

    def anterior(self) -> "Periodo":
        return periodo_de(self.inicio - datetime.timedelta(days=1), self.periodicidad)

    def siguiente(self) -> "Periodo":
        return periodo_de(self.fin + datetime.timedelta(days=1), self.periodicidad)

    def como_dict(self) -> dict:
        return {"inicio": self.inicio, "fin": self.fin, "nombre": self.nombre, "periodicidad": self.periodicidad}


def fin_de_mes(anio: int, mes: int) -> datetime.date:
    return datetime.date(anio, mes, calendar.monthrange(anio, mes)[1])


def periodo_de(fecha: datetime.date, periodicidad: str) -> Periodo:
    """El periodo legal que contiene `fecha` (ene-feb, mar-abr… o ene-abr, may-ago, sep-dic)."""
    meses = MESES_POR_PERIODO[periodicidad]
    mes_inicio = ((fecha.month - 1) // meses) * meses + 1
    mes_fin = mes_inicio + meses - 1
    return Periodo(datetime.date(fecha.year, mes_inicio, 1), fin_de_mes(fecha.year, mes_fin), periodicidad)


def periodos_entre(desde: datetime.date, hasta: datetime.date, periodicidad: str) -> list[Periodo]:
    """Los periodos legales que tocan el rango, en orden."""
    resultado, p = [], periodo_de(desde, periodicidad)
    while p.inicio <= hasta:
        resultado.append(p)
        p = p.siguiente()
    return resultado


def meses_entre(desde: datetime.date, hasta: datetime.date) -> list[datetime.date]:
    """Primer día de cada mes del rango."""
    resultado, actual = [], desde.replace(day=1)
    while actual <= hasta:
        resultado.append(actual)
        actual = (actual + datetime.timedelta(days=32)).replace(day=1)
    return resultado


def rango_anterior(desde: datetime.date, hasta: datetime.date) -> tuple[datetime.date, datetime.date]:
    """El rango de igual duración inmediatamente antes (para comparar). Si el rango son meses completos, se compara
    con los mismos meses completos anteriores."""
    if desde.day == 1 and hasta == fin_de_mes(hasta.year, hasta.month):
        meses = (hasta.year - desde.year) * 12 + hasta.month - desde.month + 1
        fin = desde - datetime.timedelta(days=1)
        mes_inicio = fin.month - meses + 1
        anio = fin.year
        while mes_inicio < 1:
            mes_inicio += 12
            anio -= 1
        return datetime.date(anio, mes_inicio, 1), fin
    dias = (hasta - desde).days + 1
    return desde - datetime.timedelta(days=dias), desde - datetime.timedelta(days=1)
