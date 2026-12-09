from django.apps import AppConfig


class MigracionConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.migracion"
    verbose_name = "Migración de los Excel (ETL)"
