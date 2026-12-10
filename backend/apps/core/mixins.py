"""Mixins reutilizables para las vistas de la API."""


class AuditoriaMixin:
    """Llena `creado_por` y `actualizado_por` (campos de `ModeloBase`) con el usuario de la petición."""

    def perform_create(self, serializer):
        serializer.save(creado_por=self.request.user, actualizado_por=self.request.user)

    def perform_update(self, serializer):
        serializer.save(actualizado_por=self.request.user)


class SinBorrarMixin:
    """Los datos de negocio no se borran: se desactivan (`activo=False`) o se anulan. Ver CLAUDE.md §4.6."""

    http_method_names = ["get", "post", "put", "patch", "head", "options"]
