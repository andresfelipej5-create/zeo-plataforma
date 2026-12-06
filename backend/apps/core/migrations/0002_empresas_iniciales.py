"""Datos iniciales: las dos empresas identificadas en los Excel.

ZËO SAS: NIT tomado del encabezado de 'Ejemplo Cotizacion.xlsx'.
JB: persona natural de Johan; su documento no está en los archivos (pendiente).
"""
from django.db import migrations

EMPRESAS = [
    {"codigo": "ZEO", "nombre": "ZËO SAS", "tipo_persona": "JURIDICA",
     "numero_documento": "901900431", "digito_verificacion": "1", "responsable_iva": True},
    {"codigo": "JB", "nombre": "Johan Beltrán (persona natural)", "tipo_persona": "NATURAL",
     "numero_documento": "", "digito_verificacion": "", "responsable_iva": False},
]


def crear(apps, schema_editor):
    Empresa = apps.get_model("core", "Empresa")
    for datos in EMPRESAS:
        Empresa.objects.update_or_create(codigo=datos["codigo"], defaults=datos)


def borrar(apps, schema_editor):
    apps.get_model("core", "Empresa").objects.filter(codigo__in=["ZEO", "JB"]).delete()


class Migration(migrations.Migration):
    dependencies = [("core", "0001_initial")]
    operations = [migrations.RunPython(crear, borrar)]
