import django_filters
from django.db.models import Q

from .models import Egreso


class EgresoFilter(django_filters.FilterSet):
    """`?categoria=&proveedor=&cuenta=&activo=true&desde=&hasta=&q=`. La empresa la aplica el mixin.

    `q` busca en el concepto, a quién se le pagó y la referencia.
    """

    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")
    q = django_filters.CharFilter(method="buscar")

    class Meta:
        model = Egreso
        fields = ["categoria", "proveedor", "cuenta", "activo"]

    def buscar(self, queryset, nombre, valor):
        valor = valor.strip()
        if not valor:
            return queryset
        return queryset.filter(
            Q(concepto__icontains=valor)
            | Q(beneficiario__icontains=valor)
            | Q(proveedor__nombre__icontains=valor)
            | Q(referencia__icontains=valor)
        )
