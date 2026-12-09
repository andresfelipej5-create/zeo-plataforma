from django.apps import AppConfig


class ReportesConfig(AppConfig):
    """Solo lectura: reúne costos, facturación y recaudos (cartera, T-40). No tiene modelos."""

    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.reportes"
