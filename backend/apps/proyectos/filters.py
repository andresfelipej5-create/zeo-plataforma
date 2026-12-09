import django_filters

from .models import Programacion, Proyecto
from .selectors import buscar_proyectos


class ProyectoFilter(django_filters.FilterSet):
    """`?q=rio septiembre&cliente=<id>&estado=PROGRAMADO&anio=2026&mes=9`. La empresa la aplica FiltroEmpresaMixin."""

    q = django_filters.CharFilter(method="filtrar_q")
    # `?agendado=false`: proyectos sin ningún día vigente en el calendario.
    agendado = django_filters.BooleanFilter(method="filtrar_agendado")

    class Meta:
        model = Proyecto
        fields = ["cliente", "estado", "anio", "mes"]

    def filtrar_q(self, queryset, nombre, valor):
        return buscar_proyectos(queryset, valor)

    def filtrar_agendado(self, queryset, nombre, valor):
        con_dias = queryset.filter(programacion__activo=True).values("pk")
        return queryset.filter(pk__in=con_dias) if valor else queryset.exclude(pk__in=con_dias)


class ProgramacionFilter(django_filters.FilterSet):
    """Calendario: `?desde=2026-09-01&hasta=2026-09-30&proyecto=<id>&activo=true`."""

    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")

    class Meta:
        model = Programacion
        fields = ["proyecto", "activo"]
