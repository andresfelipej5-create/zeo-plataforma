"""Filtro global por empresa (ZËO / JB / ambas). Ver E1-2 en docs/DEVELOPMENT_ROADMAP.md.

Toda lista de un modelo que tenga empresa usa `FiltroEmpresaMixin`; el frontend envía `?empresa=ZEO|JB`
según el selector de la barra superior. Sin parámetro (o `?empresa=AMBAS`) se devuelven las dos empresas.
"""

from rest_framework.exceptions import ValidationError

from .models import Empresa

PARAMETRO_EMPRESA = "empresa"
VALORES_AMBAS = {"", "AMBAS"}


def filtrar_por_empresa(queryset, codigo: str | None, campo: str = "empresa"):
    """Filtra `queryset` por el código de empresa. `campo` es la ruta a la FK (p. ej. 'proyecto__empresa')."""
    codigo = (codigo or "").strip().upper()
    if codigo in VALORES_AMBAS:
        return queryset
    if not Empresa.objects.filter(codigo=codigo).exists():
        raise ValidationError({PARAMETRO_EMPRESA: [f"Empresa desconocida: «{codigo}». Use ZEO, JB o AMBAS."]})
    return queryset.filter(**{f"{campo}__codigo": codigo})


class FiltroEmpresaMixin:
    """Mixin para ViewSets: aplica `?empresa=` al queryset. Cambiar `campo_empresa` si la FK no es directa."""

    campo_empresa = "empresa"

    def get_queryset(self):
        queryset = super().get_queryset()
        return filtrar_por_empresa(queryset, self.request.query_params.get(PARAMETRO_EMPRESA), self.campo_empresa)
