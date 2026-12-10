import django_filters

from .models import CostoProyecto, PagoProveedor


class CostoFilter(django_filters.FilterSet):
    """`?proyecto=&proveedor=&categoria=&activo=true&desde=&hasta=&con_saldo=true`. La empresa la aplica el mixin.

    `desde`/`hasta` filtran por la fecha del servicio (consolidado de un proveedor en un periodo, RF-44).
    """

    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")
    con_saldo = django_filters.BooleanFilter(method="filtrar_con_saldo")

    class Meta:
        model = CostoProyecto
        fields = ["proyecto", "proveedor", "categoria", "activo"]

    def filtrar_con_saldo(self, queryset, nombre, valor):
        return queryset.filter(saldo__gt=0) if valor else queryset.filter(saldo__lte=0)


class PagoFilter(django_filters.FilterSet):
    """`?proveedor=&activo=true&desde=&hasta=&proyecto=` (pagos que cubren costos de ese proyecto)."""

    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")
    proyecto = django_filters.NumberFilter(method="filtrar_proyecto")

    class Meta:
        model = PagoProveedor
        fields = ["proveedor", "activo"]

    def filtrar_proyecto(self, queryset, nombre, valor):
        return queryset.filter(aplicaciones__costo__proyecto=valor).distinct()
