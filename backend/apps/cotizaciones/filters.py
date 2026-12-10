import django_filters

from .models import Cotizacion


class CotizacionFilter(django_filters.FilterSet):
    """`?cliente=<id>&estado=ENVIADA&anio=2026&mes=9&desde=2026-01-01&hasta=2026-03-31`.

    La empresa la aplica FiltroEmpresaMixin. `desde` y `hasta` incluyen el día indicado.
    """

    anio = django_filters.NumberFilter(field_name="fecha", lookup_expr="year")
    mes = django_filters.NumberFilter(field_name="fecha", lookup_expr="month")
    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")

    class Meta:
        model = Cotizacion
        fields = ["cliente", "estado"]
