from django.apps import AppConfig


class FacturacionConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.facturacion"

    def ready(self):
        # Registra la revisión de lo facturado cuando cambia el valor de un proyecto (D-32).
        from . import services  # noqa: F401
