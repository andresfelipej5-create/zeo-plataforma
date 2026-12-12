"""API de cotizaciones (E2-3). Las vistas solo validan, llaman a services.py y responden."""

from django.db.models import Prefetch
from rest_framework import serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.catalogos.services import ParametroNoEncontrado
from apps.core.filters import FiltroEmpresaMixin
from apps.core.mixins import SinBorrarMixin
from apps.core.permissions import PermisosDeModelo

from . import selectors, services
from .filters import CotizacionFilter
from .models import Cotizacion, CotizacionItem
from .serializers import (
    AprobarSerializer,
    CotizacionListaSerializer,
    CotizacionSerializer,
    NumeroSugeridoSerializer,
    VistaPreviaSerializer,
)


def _error(error: Exception) -> Response:
    return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)


class CotizacionViewSet(FiltroEmpresaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Cotizaciones. Se crean y editan en BORRADOR; luego se envían, aprueban, rechazan o anulan.

    Lista: `?empresa=`, `?cliente=`, `?estado=`, `?anio=`, `?mes=`, `?desde=`, `?hasta=`,
    `?search=` (número, cliente, referencia, trabajo). `resumen/` acepta los mismos filtros.
    """

    queryset = Cotizacion.objects.select_related("empresa", "cliente", "contacto")
    permission_classes = [PermisosDeModelo]
    filterset_class = CotizacionFilter
    search_fields = ["numero", "cliente__nombre", "referencia", "trabajo"]
    ordering_fields = ["fecha", "numero", "total", "creado_en"]
    ordering = ["-fecha", "-id"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action != "list":
            items = CotizacionItem.objects.select_related("categoria", "proveedor").order_by("orden", "id")
            queryset = queryset.prefetch_related(Prefetch("items", queryset=items))
        return queryset

    def get_serializer_class(self):
        return CotizacionListaSerializer if self.action == "list" else CotizacionSerializer

    def _responder(self, cotizacion, codigo=status.HTTP_200_OK):
        cotizacion = self.get_queryset().get(pk=cotizacion.pk)
        return Response(CotizacionSerializer(cotizacion, context=self.get_serializer_context()).data, status=codigo)

    def create(self, request, *args, **kwargs):
        try:
            return super().create(request, *args, **kwargs)
        except ParametroNoEncontrado as error:
            return _error(error)

    def update(self, request, *args, **kwargs):
        try:
            return super().update(request, *args, **kwargs)
        except ParametroNoEncontrado as error:
            return _error(error)

    # --- Acciones de estado ---------------------------------------------------------------------------------

    def _cambiar_estado(self, request, accion, datos_aprobacion=None):
        try:
            cotizacion = services.cambiar_estado(
                self.get_object(), accion, request.user, datos_aprobacion=datos_aprobacion
            )
        except services.ErrorCotizacion as error:
            return _error(error)
        return self._responder(cotizacion)

    @action(detail=True, methods=["post"])
    def enviar(self, request, pk=None):
        return self._cambiar_estado(request, "enviar")

    @action(detail=True, methods=["post"])
    def aprobar(self, request, pk=None):
        """Aprueba y crea el proyecto (E3-1). Opcional: `{"fecha_inicio": "AAAA-MM-DD", "fecha_fin": ...}`."""
        entrada = AprobarSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        return self._cambiar_estado(request, "aprobar", entrada.validated_data)

    @action(detail=True, methods=["post"])
    def rechazar(self, request, pk=None):
        return self._cambiar_estado(request, "rechazar")

    @action(detail=True, methods=["post"])
    def anular(self, request, pk=None):
        # Anular es como borrar: solo quien tenga ese permiso (Administrador). SECURITY.md §3.
        if not request.user.has_perm("cotizaciones.delete_cotizacion"):
            raise PermissionDenied("Solo el Administrador puede anular cotizaciones.")
        return self._cambiar_estado(request, "anular")

    @action(detail=True, methods=["post"])
    def duplicar(self, request, pk=None):
        try:
            nueva = services.duplicar(self.get_object(), request.user)
        except (services.ErrorCotizacion, ParametroNoEncontrado) as error:
            return _error(error)
        return self._responder(nueva, status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def ajustar(self, request, pk=None):
        """Nueva versión en borrador de una cotización aprobada (D-32). Al aprobarla reemplaza a la anterior."""
        if not request.user.has_perm("cotizaciones.add_cotizacion"):
            raise PermissionDenied("No tienes permiso para crear cotizaciones.")
        try:
            nueva = services.ajustar(self.get_object(), request.user)
        except (services.ErrorCotizacion, ParametroNoEncontrado) as error:
            return _error(error)
        return self._responder(nueva, status.HTTP_201_CREATED)

    # --- Historial y número ----------------------------------------------------------------------------------

    @action(detail=False, methods=["get"])
    def resumen(self, request):
        """Cantidad y valor por estado con los mismos filtros de la lista (el frontend no manda `estado`)."""
        return Response(selectors.resumen_cotizaciones(self.filter_queryset(self.get_queryset())))

    @action(detail=False, methods=["get"], url_path="siguiente-numero")
    def siguiente_numero(self, request):
        """Número que tendrá la próxima cotización de `?empresa=` en `?fecha=` (no lo reserva)."""
        entrada = NumeroSugeridoSerializer(data=request.query_params)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        return Response({"numero": services.numero_sugerido(datos["empresa"], datos["fecha"])})

    # --- Vista previa ---------------------------------------------------------------------------------------

    @action(detail=False, methods=["post"], url_path="vista-previa")
    def vista_previa(self, request):
        """Calcula los totales sin guardar, con el MISMO servicio que al guardar (el frontend no calcula dinero)."""
        entrada = VistaPreviaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        datos = entrada.validated_data
        lineas = [
            services.LineaCalculo(
                cantidad=d["cantidad"],
                dias=d["dias"],
                dias_viaje=d["dias_viaje"],
                valor_unitario=d["valor_unitario"],
                costo_unitario_estimado=d.get("costo_unitario_estimado"),
                fuente=d.get("fuente", ""),
            )
            for d in datos["items"]
        ]
        try:
            t = services.calcular_totales(datos["empresa"], datos["fecha"], datos["sumar_retenciones"], lineas)
        except ParametroNoEncontrado as error:
            return _error(error)
        decimal = serializers.DecimalField(max_digits=14, decimal_places=2)
        porcentaje = serializers.DecimalField(max_digits=7, decimal_places=5)
        return Response(
            {
                "pct_iva": porcentaje.to_representation(t.pct_iva),
                "pct_rte_fte": porcentaje.to_representation(t.pct_rte_fte),
                "pct_rte_ica": porcentaje.to_representation(t.pct_rte_ica),
                **{
                    campo: decimal.to_representation(getattr(t, campo))
                    for campo in (
                        "subtotal",
                        "valor_rte_fte",
                        "valor_rte_ica",
                        "total_antes_iva",
                        "valor_iva",
                        "total",
                        "costo_estimado",
                        "margen_esperado",
                    )
                },
                "items_sin_costo": t.items_sin_costo,
                "totales_items": [decimal.to_representation(v) for v in t.totales_items],
            }
        )
