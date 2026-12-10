"""API de clientes, contactos y proveedores (E1-3, E1-4). Sin borrado: se desactivan con `activo=false`."""

from django.db.models import Prefetch
from rest_framework import viewsets

from apps.core.mixins import AuditoriaMixin, SinBorrarMixin
from apps.core.permissions import PermisosDeModelo

from .models import Cliente, ContactoCliente, Proveedor
from .serializers import ClienteDetalleSerializer, ClienteSerializer, ContactoClienteSerializer, ProveedorSerializer


class ClienteViewSet(AuditoriaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Clientes. Búsqueda `?search=` por nombre, razón social o documento; `?activo=true|false`."""

    queryset = Cliente.objects.all()
    permission_classes = [PermisosDeModelo]
    filterset_fields = ["activo"]
    search_fields = ["nombre", "razon_social", "numero_documento"]
    ordering_fields = ["nombre", "creado_en", "dias_pago"]
    ordering = ["nombre"]

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "retrieve":
            queryset = queryset.prefetch_related(
                Prefetch("contactos", queryset=ContactoCliente.objects.order_by("-activo", "nombre"))
            )
        return queryset

    def get_serializer_class(self):
        return ClienteDetalleSerializer if self.action == "retrieve" else ClienteSerializer


class ContactoClienteViewSet(AuditoriaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Contactos de un cliente: `?cliente=<id>`."""

    queryset = ContactoCliente.objects.select_related("cliente")
    serializer_class = ContactoClienteSerializer
    permission_classes = [PermisosDeModelo]
    filterset_fields = ["cliente", "activo"]
    search_fields = ["nombre", "email"]
    ordering = ["nombre"]


class ProveedorViewSet(AuditoriaMixin, SinBorrarMixin, viewsets.ModelViewSet):
    """Proveedores (sin datos sensibles). `?search=`, `?activo=`, `?categorias=<id>`."""

    queryset = Proveedor.objects.prefetch_related("categorias")
    serializer_class = ProveedorSerializer
    permission_classes = [PermisosDeModelo]
    filterset_fields = ["activo", "condicion_pago", "categorias"]
    search_fields = ["nombre", "numero_documento"]
    ordering_fields = ["nombre", "creado_en", "dias_credito"]
    ordering = ["nombre"]
