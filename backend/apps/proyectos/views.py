"""API de proyectos y programación (E3-2, E3-3). Las vistas solo validan, llaman a services.py y responden."""

from django.db.models import Prefetch
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.core.filters import PARAMETRO_EMPRESA, FiltroEmpresaMixin, filtrar_por_empresa
from apps.core.mixins import AuditoriaMixin, SinBorrarMixin
from apps.core.permissions import PermisosDeModelo

from . import selectors, services
from .filters import ProgramacionFilter, ProyectoFilter
from .models import Programacion, Proyecto, ProyectoDesglose
from .serializers import (
    AgendarRangoSerializer,
    ProgramacionSerializer,
    ProyectoListaSerializer,
    ProyectoSerializer,
)


class ProyectoViewSet(FiltroEmpresaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Proyectos. Lista: `?empresa=`, `?cliente=`, `?estado=`, `?anio=`, `?mes=`, `?q=` (búsqueda como se habla:
    "rio septiembre"). `resumen/` acepta los mismos filtros. Se crean al aprobar una cotización o directamente."""

    queryset = Proyecto.objects.select_related("empresa", "cliente", "cotizacion")
    permission_classes = [PermisosDeModelo]
    filterset_class = ProyectoFilter
    ordering_fields = ["fecha_inicio", "valor_neto", "anio", "mes", "creado_en"]
    ordering = ["-anio", "-mes", "-fecha_inicio", "-id"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action not in ("list", "resumen"):
            queryset = queryset.prefetch_related(
                Prefetch("desglose", queryset=ProyectoDesglose.objects.select_related("categoria")),
                Prefetch(
                    "programacion",
                    queryset=Programacion.objects.select_related("proyecto__cliente", "proyecto__empresa"),
                ),
            )
        return queryset

    def get_serializer_class(self):
        return ProyectoListaSerializer if self.action == "list" else ProyectoSerializer

    @action(detail=False, methods=["get"])
    def resumen(self, request):
        return Response(selectors.resumen_proyectos(self.filter_queryset(self.get_queryset())))

    def _cambiar_estado(self, request, accion):
        if not request.user.has_perm("proyectos.change_proyecto"):
            return Response({"detail": "No tienes permiso para cambiar el estado."}, status=status.HTTP_403_FORBIDDEN)
        try:
            proyecto = services.cambiar_estado(self.get_object(), accion, request.user)
        except services.ErrorProyecto as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(ProyectoSerializer(self.get_queryset().get(pk=proyecto.pk)).data)

    @action(detail=True, methods=["post"])
    def iniciar(self, request, pk=None):
        """Programado → en curso (D-20)."""
        return self._cambiar_estado(request, "iniciar")

    @action(detail=True, methods=["post"])
    def realizar(self, request, pk=None):
        """Programado o en curso → realizado."""
        return self._cambiar_estado(request, "realizar")

    @action(detail=True, methods=["post"])
    def cancelar(self, request, pk=None):
        """Programado o en curso → cancelado (no si tiene facturas vigentes)."""
        return self._cambiar_estado(request, "cancelar")

    @action(detail=True, methods=["post"])
    def reabrir(self, request, pk=None):
        """En curso, realizado o cancelado → programado (para corregir)."""
        return self._cambiar_estado(request, "reabrir")

    @action(detail=True, methods=["post"])
    def agendar(self, request, pk=None):
        """Agenda un día por fecha entre `desde` y `hasta` (las ya agendadas se saltan)."""
        proyecto = self.get_object()
        if not request.user.has_perm("proyectos.add_programacion"):
            return Response({"detail": "No tienes permiso para agendar."}, status=status.HTTP_403_FORBIDDEN)
        entrada = AgendarRangoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            creados = services.agendar_rango(proyecto, usuario=request.user, **entrada.validated_data)
        except services.ErrorProyecto as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"agendados": len(creados)}, status=status.HTTP_201_CREATED)


class ProgramacionViewSet(FiltroEmpresaMixin, AuditoriaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Días agendados (calendario). `?desde=&hasta=&proyecto=&activo=&empresa=`.

    No se borran: para quitar un día del calendario se envía `activo=false`.
    """

    queryset = Programacion.objects.select_related("proyecto__cliente", "proyecto__empresa")
    serializer_class = ProgramacionSerializer
    permission_classes = [PermisosDeModelo]
    filterset_class = ProgramacionFilter
    campo_empresa = "proyecto__empresa"
    ordering = ["fecha", "hora_inicio", "id"]
    pagination_class = None  # El calendario pide un mes a la vez.

    def list(self, request, *args, **kwargs):
        if not (request.query_params.get("desde") and request.query_params.get("hasta")) and not (
            request.query_params.get("proyecto")
        ):
            return Response({"detail": "Indica `desde` y `hasta` (o `proyecto`)."}, status=status.HTTP_400_BAD_REQUEST)
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=["get"])
    def agenda(self, request):
        """Recordatorio diario: días agendados de hoy a 7 días y proyectos sin agendar. `?empresa=`.
        "Hoy" es la fecha de Bogotá (TIME_ZONE), no la del navegador."""
        hoy = timezone.localdate()
        proyectos = filtrar_por_empresa(Proyecto.objects.all(), request.query_params.get(PARAMETRO_EMPRESA), "empresa")
        datos = selectors.agenda(self.get_queryset(), proyectos, hoy)
        return Response(
            {
                "hoy": hoy,
                "dias": ProgramacionSerializer(datos["dias"], many=True).data,
                "sin_agendar": datos["sin_agendar"],
            }
        )
