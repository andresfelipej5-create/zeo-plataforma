import django_filters
from django.db.models import Q

from apps.facturacion.filters import DocumentoFilter
from apps.facturacion.models import DocumentoCobro

from .models import Recaudo


class RecaudoFilter(django_filters.FilterSet):
    """`?cliente=&activo=&desde=&hasta=&documento=&proyecto=`."""

    desde = django_filters.DateFilter(field_name="fecha", lookup_expr="gte")
    hasta = django_filters.DateFilter(field_name="fecha", lookup_expr="lte")
    documento = django_filters.NumberFilter(field_name="aplicaciones__documento", distinct=True)
    proyecto = django_filters.NumberFilter(method="del_proyecto")

    class Meta:
        model = Recaudo
        fields = ["cliente", "activo", "cuenta"]

    def del_proyecto(self, queryset, nombre, valor):
        """Pagos aplicados a documentos que cubren el trabajo, también consolidados (D-26), o al trabajo directo
        (cobro sin documento, B-3)."""
        return queryset.filter(
            Q(aplicaciones__documento__in=DocumentoCobro.objects.cubren_proyecto(valor))
            | Q(aplicaciones__proyecto_id=valor)
        ).distinct()


class CuentaPorCobrarFilter(DocumentoFilter):
    """Los filtros de documentos más `?con_saldo=true` (solo lo que falta por cobrar, sin anulados)."""

    con_saldo = django_filters.BooleanFilter(method="filtrar_con_saldo")

    def filtrar_con_saldo(self, queryset, nombre, valor):
        if valor:
            return queryset.filter(saldo__gt=0, estado="EMITIDO")
        return queryset
