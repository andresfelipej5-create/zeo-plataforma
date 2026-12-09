"""Fechas (R-F). Formato de Colombia día/mes/año. Una fecha que no se puede leer de una sola manera queda vacía."""

import datetime
import re
from dataclasses import dataclass, field

from .texto import normalizar

MESES = {
    m: i
    for i, m in enumerate(
        "ENERO FEBRERO MARZO ABRIL MAYO JUNIO JULIO AGOSTO SEPTIEMBRE OCTUBRE NOVIEMBRE DICIEMBRE".split(), 1
    )
}


def mes_de_titulo(valor: str) -> int | None:
    """R-S1: 'ENERO' … 'DICIEMBRE' (también 'SETIEMBRE') → número de mes."""
    s = normalizar(valor)
    return 9 if s == "SETIEMBRE" else MESES.get(s)


def _fecha(anio: int, mes: int, dia: int) -> datetime.date | None:
    try:
        return datetime.date(anio, mes, dia)
    except ValueError:
        return None


def leer_fecha(celda) -> tuple[datetime.date | None, bool, list[str]]:
    """(fecha, marca_pagado, motivos). R-F1 y R-F2: el prefijo 'P' de PROV marca el costo como pagado (D-11)."""
    if not celda or str(celda.get("v", "")).strip() == "":
        return None, False, []
    if celda.get("t") == "d":
        return datetime.date.fromisoformat(str(celda["v"])[:10]), False, []
    s = str(celda["v"]).strip().upper()
    marca = s.startswith("P")
    if marca:
        s = s[1:].strip()
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{2}|\d{4})", s)
    if m:
        anio = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
        fecha = _fecha(anio, int(m[2]), int(m[1]))
        if fecha:
            return fecha, marca, []
    return None, marca, ["fecha_ilegible"]


@dataclass
class DiasTrabajo:
    dias: list[int] = field(default_factory=list)
    duracion: int | None = None
    inicio: datetime.date | None = None
    fin: datetime.date | None = None
    motivos: list[str] = field(default_factory=list)

    @property
    def fechas(self) -> list[datetime.date]:
        if not self.inicio:
            return []
        return [self.inicio.replace(day=d) for d in self.dias]


def dias_trabajo(celda, anio: int, mes: int | None) -> DiasTrabajo:
    """R-F3 y R-F4: '3' → día 3; '3 Y 4', '3,4' → días 3 y 4; '3-5' → 3, 4 y 5; '5 DIAS' → sin día exacto (duración
    5); vacío o 'DIAS' → sin día. El mes y el año salen de la sección de la hoja."""
    r = DiasTrabajo()
    if not mes:
        r.motivos.append("sin_mes")
        return r
    if not celda or str(celda.get("v", "")).strip() == "":
        r.motivos.append("sin_dia")
        return r
    if celda.get("t") == "d":
        fecha = datetime.date.fromisoformat(str(celda["v"])[:10])
        r.motivos.append("fecha_completa_en_columna_dia")
        if (fecha.year, fecha.month) != (anio, mes):
            r.motivos.append("fecha_fuera_de_la_seccion")
            return r
        r.dias, r.inicio = [fecha.day], fecha
        return r
    s = normalizar(str(celda["v"]))
    if celda.get("t") == "n" and re.fullmatch(r"\d+(\.0+)?", s):
        s = s.split(".")[0]
    m = re.fullmatch(r"(\d+)\s*DIAS?", s)
    if m:
        r.duracion = int(m[1])
        r.motivos.append("dias_sin_fecha")
        return r
    if s in ("DIAS", "DIA"):
        r.motivos.append("sin_dia")
        return r
    m = re.fullmatch(r"(\d{1,2})\s*-\s*(\d{1,2})", s)
    if m and int(m[1]) < int(m[2]):
        dias = list(range(int(m[1]), int(m[2]) + 1))
    else:
        partes = [p for p in re.split(r"\s*(?:,|\bY\b|\s)\s*", s) if p]
        if not partes or not all(p.isdigit() for p in partes):
            r.motivos.append("dia_ilegible")
            return r
        dias = [int(p) for p in partes]
    if any(b <= a for a, b in zip(dias, dias[1:], strict=False)):
        r.motivos.append("dias_no_crecientes")
        dias = dias[:1]
    if any(_fecha(anio, mes, d) is None for d in dias):
        r.motivos.append("fecha_imposible")
        return r
    r.dias, r.duracion = dias, len(dias)
    r.inicio = _fecha(anio, mes, dias[0])
    r.fin = _fecha(anio, mes, dias[-1]) if len(dias) > 1 else None
    return r


def fin_de_mes(anio: int, mes: int) -> datetime.date:
    siguiente = datetime.date(anio + (mes == 12), mes % 12 + 1, 1)
    return siguiente - datetime.timedelta(days=1)
