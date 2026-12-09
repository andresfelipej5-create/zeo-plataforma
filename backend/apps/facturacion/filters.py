import django_filters
from django.db.models import Q

from .models import DocumentoCobro


class DocumentoFilter(django_filters.FilterSet):
    """`?proyecto=&cliente=&estado=&tipo=&desde=&hasta=&q=` (fechas de emisión; q: número, cliente o referencia).

    `proyecto` trae también los documentos consolidados que cubren ese trabajo aunque no sea el principal (D-26).
    """

    proyecto = django_filters.NumberFilter(method="del_proyecto")
    cliente = django_filters.NumberFilter(field_name="proyecto__cliente")
    desde = django_filters.DateFilter(field_name="fecha_emision", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha_emision", lookup_expr="lte")
    q = django_filters.CharFilter(method="buscar")

    class Meta:
        model = DocumentoCobro
        fields = ["estado", "tipo"]

    def del_proyecto(self, queryset, nombre, valor):
        # Subconsulta (no unión): así no se duplican sumas si la lista viene anotada con saldos.
        return queryset.filter(pk__in=DocumentoCobro.objects.cubren_proyecto(valor))

    def buscar(self, queryset, nombre, valor):
        for palabra in valor.split():
            queryset = queryset.filter(
                Q(numero__icontains=palabra)
                | Q(proyecto__cliente__nombre__icontains=palabra)
                | Q(proyecto__referencia__icontains=palabra)
            )
        return queryset
