from django.apps import AppConfig


class TributarioConfig(AppConfig):
    """Control tributario (T-67): lee facturación, recaudos, costos y egresos; guarda perfil, reglas, obligaciones y
    reservas. Ninguna otra app depende de esta."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.tributario"
    verbose_name = "Control tributario"
