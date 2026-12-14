"""API de costos, pagos a proveedores y cuentas por pagar (E4). Las vistas validan, llaman a services.py y responden."""

from django.db.models import Prefetch
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from apps.core.filters import FiltroEmpresaMixin
from apps.core.formato import montos_a_texto
from apps.core.mixins import SinBorrarMixin
from apps.core.permissions import PermisosDeModelo
from apps.proyectos.models import Proyecto

from . import selectors, services
from .filters import CostoFilter, PagoFilter
from .models import CostoProyecto, PagoProveedor, PagoProveedorAplicacion
from .serializers import CostoSerializer, PagoSerializer, RegistrarCostosSerializer, RegistrarPagoSerializer


class PaginaCostos(PageNumberPagination):
    """50 por página; la pantalla de pagar pide hasta 500 de un proveedor (`?page_size=`) para verlos todos juntos."""

    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


def _error(error: Exception) -> Response:
    return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)


_texto = montos_a_texto


class CostoViewSet(FiltroEmpresaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Costos de proyectos. Lista con `?proyecto=&proveedor=&categoria=&activo=&desde=&hasta=&con_saldo=&empresa=`.

    - `resumen/`: totales (valor, pagado, saldo) de la lista filtrada; con `proveedor`+`desde`/`hasta` es el
      consolidado del periodo (RF-44).
    - `por-pagar/`: lo que se debe agrupado por proveedor, con vencidos (E4-3).
    - `sugeridos/?proyecto=`: costos sugeridos desde la cotización (RF-41); `registrar-varios/` los guarda.
    - `{id}/anular/`: anula un costo sin pagos (solo Administrador: anular es como borrar).
    """

    queryset = selectors.con_saldo(
        CostoProyecto.objects.select_related("empresa", "proyecto__cliente", "proveedor", "categoria")
    )
    serializer_class = CostoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = PaginaCostos
    filterset_class = CostoFilter
    ordering_fields = ["fecha", "valor", "creado_en"]
    ordering = ["-fecha", "-id"]

    @action(detail=False, methods=["get"])
    def resumen(self, request):
        return Response(_texto(selectors.resumen_costos(self.filter_queryset(self.get_queryset()))))

    @action(detail=False, methods=["get"], url_path="por-pagar")
    def por_pagar(self, request):
        """Cuentas por pagar. "Hoy" es la fecha de Bogotá (TIME_ZONE)."""
        datos = selectors.cuentas_por_pagar(self.filter_queryset(self.get_queryset()), timezone.localdate())
        return Response(_texto(datos))

    @action(detail=False, methods=["get"])
    def sugeridos(self, request):
        pk = request.query_params.get("proyecto")
        if not pk or not pk.isdigit():
            return Response({"detail": "Indica el `proyecto`."}, status=status.HTTP_400_BAD_REQUEST)
        proyecto = get_object_or_404(Proyecto.objects.select_related("cotizacion"), pk=pk)
        return Response(_texto(services.sugerencias_de_cotizacion(proyecto)))

    @action(detail=False, methods=["post"], url_path="registrar-varios")
    def registrar_varios(self, request):
        entrada = RegistrarCostosSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            costos = services.registrar_costos(
                proyecto=entrada.validated_data["proyecto"],
                lineas=entrada.validated_data["costos"],
                usuario=request.user,
            )
        except services.ErrorCosto as error:
            return _error(error)
        return Response(CostoSerializer(costos, many=True).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="confirmar-deuda")
    def confirmar_deuda(self, request, pk=None):
        """Un costo «por confirmar» (B-9) que no se ha pagado: vuelve a lo que se debe (T-60)."""
        if not request.user.has_perm("costos.change_costoproyecto"):
            raise PermissionDenied("No tienes permiso para cambiar costos.")
        try:
            services.confirmar_deuda(self.get_object(), request.user)
        except services.ErrorCosto as error:
            return _error(error)
        return Response(CostoSerializer(self.get_queryset().get(pk=pk)).data)

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("costos.delete_costoproyecto"):
            raise PermissionDenied("Solo el Administrador puede anular costos.")
        try:
            costo = services.anular_costo(self.get_object(), request.user)
        except services.ErrorCosto as error:
            return _error(error)
        return Response(CostoSerializer(costo).data)


class PagoProveedorViewSet(FiltroEmpresaMixin, viewsets.ReadOnlyModelViewSet):
    """Pagos a proveedores. `?proveedor=&activo=&desde=&hasta=&proyecto=&empresa=`.

    Se registran con POST (el valor = suma de lo aplicado a cada costo) y no se editan: si hubo un error se anulan
    (`{id}/anular/`, solo Administrador) y se registran de nuevo.
    """

    queryset = PagoProveedor.objects.select_related("empresa", "proveedor", "cuenta").prefetch_related(
        Prefetch(
            "aplicaciones",
            queryset=PagoProveedorAplicacion.objects.select_related("costo__categoria", "costo__proyecto__cliente"),
        )
    )
    serializer_class = PagoSerializer
    permission_classes = [PermisosDeModelo]
    filterset_class = PagoFilter
    ordering_fields = ["fecha", "valor", "creado_en"]
    ordering = ["-fecha", "-id"]

    def create(self, request, *args, **kwargs):
        entrada = RegistrarPagoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            pago = services.registrar_pago_proveedor(usuario=request.user, **entrada.validated_data)
        except services.ErrorCosto as error:
            return _error(error)
        return Response(PagoSerializer(self.get_queryset().get(pk=pago.pk)).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("costos.delete_pagoproveedor"):
            raise PermissionDenied("Solo el Administrador puede anular pagos.")
        try:
            pago = services.anular_pago(self.get_object(), request.user)
        except services.ErrorCosto as error:
            return _error(error)
        return Response(PagoSerializer(pago).data)
