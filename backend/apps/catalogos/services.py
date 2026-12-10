"""Reglas de los catálogos. Los porcentajes tributarios SIEMPRE se obtienen de aquí (CLAUDE.md §4.4)."""

import datetime

from django.db.models import Q

from .models import ParametroTributario


class ParametroNoEncontrado(Exception):
    """No hay un parámetro tributario vigente para el código y la fecha pedidos."""


def parametro_vigente(codigo: str, fecha: datetime.date) -> ParametroTributario:
    """Devuelve el parámetro de `codigo` (IVA, RTE_FTE, RTE_ICA) vigente en `fecha`.

    Vigente = `vigente_desde <= fecha` y (`vigente_hasta` vacío o `>= fecha`). Si hay varios, gana el más reciente.
    """
    parametro = (
        ParametroTributario.objects.filter(codigo=codigo, vigente_desde__lte=fecha)
        .filter(Q(vigente_hasta__isnull=True) | Q(vigente_hasta__gte=fecha))
        .order_by("-vigente_desde")
        .first()
    )
    if parametro is None:
        raise ParametroNoEncontrado(f"No hay un parámetro {codigo} vigente el {fecha:%Y-%m-%d}.")
    return parametro


def parametros_vigentes(fecha: datetime.date) -> list[ParametroTributario]:
    """Un parámetro por código vigente en `fecha` (se omiten los códigos sin parámetro vigente)."""
    resultado = []
    for codigo in ParametroTributario.Codigo.values:
        try:
            resultado.append(parametro_vigente(codigo, fecha))
        except ParametroNoEncontrado:
            continue
    return resultado
