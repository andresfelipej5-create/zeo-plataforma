"""Comandos del ETL (docs/etl/ETL_EXECUTION_GUIDE.md). Código de salida: 0 bien, 1 error, 2 compuertas o cuadres."""

from django.contrib.auth import get_user_model
from django.core.management.base import CommandError

from apps.migracion.models import Lote


def usuario(nombre: str | None):
    if not nombre:
        return None
    try:
        return get_user_model().objects.get(username=nombre)
    except get_user_model().DoesNotExist:
        raise CommandError(f"No existe el usuario «{nombre}».") from None


def lote(numero) -> Lote:
    try:
        return Lote.objects.get(pk=numero)
    except Lote.DoesNotExist:
        raise CommandError(f"No existe el lote {numero}.") from None
