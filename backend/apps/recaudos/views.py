"""API de recaudos y cuentas por cobrar (E6-1, E6-2). Las vistas validan, llaman a services.py y responden."""

from django.db.models import Prefetch
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.core.filters import FiltroEmpresaMixin
from apps.core.formato import montos_a_texto
from apps.core.permissions import PermisosDeModelo
from apps.facturacion.models import DocumentoCobro

from . import selectors, services
from .filters import CuentaPorCobrarFilter, RecaudoFilter
from .models import Recaudo, RecaudoAplicacion
from .serializers import (
    AnularDocumentoSerializer,
    AplicacionRecaudoSerializer,
    CuentaPorCobrarSerializer,
    RecaudoSerializer,
    RegistrarRecaudoSerializer,
)


def _error(error: Exception) -> Response:
    return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)


class RecaudoViewSet(FiltroEmpresaMixin, viewsets.ReadOnlyModelViewSet):
    """Pagos de clientes. `?cliente=&activo=&cuenta=&desde=&hasta=&documento=&proyecto=&empresa=`.

    Se registran con POST (valor recibido = Σ dinero aplicado) y no se editan: si hubo un error se anulan
    (`{id}/anular/`, solo Administrador) y se registran de nuevo.
    """

    queryset = Recaudo.objects.select_related("empresa", "cliente", "cuenta").prefetch_related(
        Prefetch("aplicaciones", queryset=RecaudoAplicacion.objects.select_related("documento__proyecto", "proyecto"))
    )
    serializer_class = RecaudoSerializer
    permission_classes = [PermisosDeModelo]
    filterset_class = RecaudoFilter
    ordering_fields = ["fecha", "valor_recibido", "creado_en"]
    ordering = ["-fecha", "-id"]

    def create(self, request, *args, **kwargs):
        entrada = RegistrarRecaudoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            recaudo = services.registrar_recaudo(usuario=request.user, **entrada.validated_data)
        except services.ErrorRecaudo as error:
            return _error(error)
        return Response(RecaudoSerializer(self.get_queryset().get(pk=recaudo.pk)).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("recaudos.delete_recaudo"):
            raise PermissionDenied("Solo el Administrador puede anular pagos.")
        try:
            recaudo = services.anular_recaudo(self.get_object(), request.user)
        except services.ErrorRecaudo as error:
            return _error(error)
        return Response(RecaudoSerializer(self.get_queryset().get(pk=recaudo.pk)).data)


class CuentaPorCobrarViewSet(FiltroEmpresaMixin, viewsets.ReadOnlyModelViewSet):
    """Facturas y cuentas de cobro con su saldo (E6-2). Filtros de documentos + `?con_saldo=true`.

    - Cada documento trae `sugerencia` (cuánto se espera recibir: dinero y retenciones pendientes).
    - Detalle: incluye además `pagos` (aplicaciones de recaudos vigentes y anulados).
    - `{id}/anular/`: anula el documento si no tiene pagos vigentes (solo Administrador). Opcional
      `{"reemplazado_por": <id>}`: el documento que lo reemplaza (B-7).
    """

    queryset = selectors.con_saldo(
        DocumentoCobro.objects.select_related("empresa", "proyecto__cliente", "reemplazado_por").prefetch_related(
            "reparto__proyecto"
        )
    )
    serializer_class = CuentaPorCobrarSerializer
    permission_classes = [PermisosDeModelo]
    filterset_class = CuentaPorCobrarFilter
    ordering_fields = ["fecha_emision", "fecha_vencimiento", "total", "saldo", "numero"]
    ordering = ["-fecha_emision", "-id"]

    def get_serializer_context(self):
        return {**super().get_serializer_context(), "hoy": timezone.localdate()}

    def retrieve(self, request, *args, **kwargs):
        documento = self.get_object()
        datos = self.get_serializer(documento).data
        pagos = documento.aplicaciones.select_related("recaudo__cuenta", "documento__proyecto").order_by(
            "-recaudo__fecha", "-id"
        )
        datos["pagos"] = [
            {
                **AplicacionRecaudoSerializer(a).data,
                "recaudo": a.recaudo_id,
                "fecha": a.recaudo.fecha,
                "cuenta_nombre": a.recaudo.cuenta.nombre if a.recaudo.cuenta else "",
                "medio": a.recaudo.medio,
                "referencia": a.recaudo.referencia,
                "activo": a.recaudo.activo,
            }
            for a in pagos
        ]
        return Response(datos)

    @action(detail=False, url_path="trabajos-sin-documento")
    def trabajos_sin_documento(self, request):
        """Trabajos del cliente que se pueden cobrar sin factura (efectivo o canje, T-48): `?cliente=&empresa=`."""
        cliente = request.query_params.get("cliente", "")
        if not cliente.isdigit():
            return Response({"detail": "Indique el cliente."}, status=status.HTTP_400_BAD_REQUEST)
        datos = selectors.trabajos_sin_documento(int(cliente), request.query_params.get("empresa"))
        return Response(montos_a_texto(datos))

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("facturacion.delete_documentocobro"):
            raise PermissionDenied("Solo el Administrador puede anular facturas o cuentas de cobro.")
        entrada = AnularDocumentoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            services.anular_documento(self.get_object(), request.user, **entrada.validated_data)
        except services.ErrorRecaudo as error:
            return _error(error)
        return Response(self.get_serializer(self.get_queryset().get(pk=pk)).data)
