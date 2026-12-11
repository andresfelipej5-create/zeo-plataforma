"""API de egresos (E10-1) y gastos fijos (E10-2). Las vistas validan, llaman a services.py y responden."""

from django.db.models import F
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core import dian
from apps.core.filters import VALORES_AMBAS, FiltroEmpresaMixin
from apps.core.formato import montos_a_texto
from apps.core.mixins import SinBorrarMixin
from apps.core.models import Empresa
from apps.core.permissions import PermisosDeModelo

from . import compras, selectors, services
from .filters import EgresoFilter
from .models import CategoriaEgreso, Egreso, FacturaEgreso, GastoFijo
from .serializers import (
    ArchivosCompraSerializer,
    CategoriaEgresoSerializer,
    EgresoSerializer,
    FacturaEgresoSerializer,
    GastoFijoSerializer,
    MesSerializer,
    PlanMesSerializer,
    PrepararMesSerializer,
    RegistrarComprasSerializer,
)


class PaginaEgresos(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


class CategoriaEgresoViewSet(viewsets.ReadOnlyModelViewSet):
    """Categorías de egreso. `?activo=true` para los selectores. Se administran desde /admin/."""

    queryset = CategoriaEgreso.objects.all()
    serializer_class = CategoriaEgresoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
    filterset_fields = ["activo", "es_gasto_fijo"]


class EgresoViewSet(FiltroEmpresaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Egresos. Lista con `?categoria=&proveedor=&cuenta=&activo=&desde=&hasta=&q=&empresa=`.

    - `resumen/`: total de los vigentes de la lista filtrada y su reparto por categoría.
    - `{id}/anular/`: anula un egreso (solo Administrador: anular es como borrar).
    """

    queryset = Egreso.objects.select_related("empresa", "categoria", "cuenta", "proveedor", "gasto_fijo", "factura")
    serializer_class = EgresoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = PaginaEgresos
    filterset_class = EgresoFilter
    ordering_fields = ["fecha", "valor", "creado_en"]
    ordering = ["-fecha", "-id"]

    @action(detail=False, methods=["get"])
    def resumen(self, request):
        return Response(montos_a_texto(selectors.resumen_egresos(self.filter_queryset(self.get_queryset()))))

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("egresos.delete_egreso"):
            raise PermissionDenied("Solo el Administrador puede anular egresos.")
        try:
            egreso = services.anular_egreso(self.get_object(), request.user)
        except services.ErrorEgreso as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(EgresoSerializer(egreso).data)


class GastoFijoViewSet(FiltroEmpresaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Gastos fijos (E10-2). Lista `?activo=&categoria=&empresa=` (sin paginar: son pocos). No se borran: `PATCH
    {activo: false}` los desactiva.

    - `mes/?periodo=AAAA-MM&empresa=`: planeado vs pagado de cada gasto en el mes, con lo sin planear y lo sin asociar.
    - `preparar-mes/` `POST {periodo, empresa?}`: crea el plan del mes de los gastos activos que no lo tengan.
    - `{id}/plan/` `POST {periodo, valor}`: fija lo planeado de ese gasto en ese mes.
    """

    queryset = GastoFijo.objects.select_related("empresa", "categoria")
    serializer_class = GastoFijoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
    filterset_fields = ["activo", "categoria"]

    @action(detail=False, methods=["get"])
    def mes(self, request):
        entrada = MesSerializer(data=request.query_params)
        entrada.is_valid(raise_exception=True)
        datos = selectors.gastos_fijos_del_mes(
            entrada.validated_data["periodo"], timezone.localdate(), request.query_params.get("empresa")
        )
        return Response(montos_a_texto(datos))

    @action(detail=False, methods=["post"], url_path="preparar-mes")
    def preparar_mes(self, request):
        entrada = PrepararMesSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        codigo = entrada.validated_data["empresa"].strip().upper()
        empresa = None
        if codigo not in VALORES_AMBAS:
            empresa = Empresa.objects.filter(codigo=codigo).first()
            if empresa is None:
                return Response({"empresa": [f"Empresa desconocida: «{codigo}»."]}, status=status.HTTP_400_BAD_REQUEST)
        creados = services.preparar_mes(
            periodo=entrada.validated_data["periodo"], usuario=request.user, empresa=empresa
        )
        return Response({"creados": len(creados)})

    @action(detail=True, methods=["post"])
    def plan(self, request, pk=None):
        entrada = PlanMesSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            plan = services.planear_mes(gasto=self.get_object(), usuario=request.user, **entrada.validated_data)
        except services.ErrorEgreso as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            montos_a_texto({"plan": plan.pk, "periodo": f"{plan.periodo:%Y-%m}", "valor": plan.valor_planeado})
        )


MENSAJE_PESO = "Los archivos pesan más de 50 MB en total. Cárguelos en varias veces."


def _leer_archivos(subidos) -> list[tuple[str, bytes]] | None:
    if sum(a.size for a in subidos) > dian.MAX_LOTE:
        return None
    return [(a.name or "", a.read()) for a in subidos]


class FacturaEgresoViewSet(
    FiltroEmpresaMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    """Facturas de proveedores por pagar que no son de un trabajo (T-56). Lista `?empresa=&proveedor=&pendientes=true`
    (con saldo), ordenadas por vencimiento. Se crean al cargar el XML; se pagan registrando un egreso con `factura`.

    - `leer-dian/` (multipart, `archivo` repetido): lee una o varias facturas de compra y propone dónde va cada una.
    - `registrar-dian/` (`archivo` + `elecciones`): registra las elegidas (egreso por pagar o costo de un trabajo).
    - `{id}/anular/`: anula una factura sin pagos (solo Administrador).
    """

    queryset = FacturaEgreso.objects.select_related("empresa", "proveedor", "categoria")
    serializer_class = FacturaEgresoSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = PaginaEgresos
    filterset_fields = ["proveedor", "categoria", "activo"]

    def get_queryset(self):
        qs = selectors.facturas_con_saldo(super().get_queryset())
        if self.request.query_params.get("pendientes") in ("true", "1"):
            qs = qs.filter(activo=True, saldo__gt=0)
        return qs.order_by(F("fecha_vencimiento").asc(), "id")

    @action(detail=False, methods=["post"], url_path="leer-dian", parser_classes=[MultiPartParser])
    def leer_dian(self, request):
        entrada = ArchivosCompraSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        archivos = _leer_archivos(entrada.validated_data["archivo"])
        if archivos is None:
            return Response({"detail": MENSAJE_PESO}, status=status.HTTP_400_BAD_REQUEST)
        try:
            resultado = compras.revisar_compras(archivos)
        except dian.ErrorArchivoDian as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(montos_a_texto(resultado))

    @action(detail=False, methods=["post"], url_path="registrar-dian", parser_classes=[MultiPartParser])
    def registrar_dian(self, request):
        entrada = RegistrarComprasSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        archivos = _leer_archivos(entrada.validated_data["archivo"])
        if archivos is None:
            return Response({"detail": MENSAJE_PESO}, status=status.HTTP_400_BAD_REQUEST)
        try:
            resultados = compras.registrar_compras(archivos, entrada.validated_data["elecciones"], request.user)
        except dian.ErrorArchivoDian as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"resultados": montos_a_texto(resultados)})

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        if not request.user.has_perm("egresos.delete_facturaegreso"):
            raise PermissionDenied("Solo el Administrador puede anular facturas.")
        try:
            factura = services.anular_factura_egreso(self.get_object(), request.user)
        except services.ErrorEgreso as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(FacturaEgresoSerializer(self.get_queryset().get(pk=factura.pk)).data)
