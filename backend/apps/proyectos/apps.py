from django.apps import AppConfig


class ProyectosConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.proyectos"

    def ready(self):
        # Registra la creación del proyecto al aprobar una cotización (E3-1).
        from . import services  # noqa: F401
