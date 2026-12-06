"""Catálogos iniciales, todos tomados de los Excel y de la reunión del 3-dic-2026.

- Categorías: columnas de desglose del Excel + ESPACIO (Johan: "me falta poner ahí espacio").
- Cuentas: BC y RAPPI (columna ING PAGO). Johan: "una es Bancolombia y la otra es Rappi".
- Parámetros: IVA 19 %, RTE FTE 4 %, RTE ICA 0,966 % (fórmulas de la cotización).
  La base mínima de retención NO está confirmada: queda vacía (DECISIONS.md).
"""
import datetime
from decimal import Decimal

from django.db import migrations

CATEGORIAS = [
    ("TRANSP", "Transporte", 10),
    ("ASIST", "Asistencia", 20),
    ("EQPO", "Equipo", 30),
    ("POSTPRO", "Postproducción", 40),
    ("FOTOS", "Fotos", 50),
    ("VIDEO", "Video", 60),
    ("ESPACIO", "Espacio", 70),
]
CUENTAS = [
    ("BC", "Bancolombia", "Bancolombia"),
    ("RAPPI", "Rappi", "Rappi (confirmar si es RappiPay)"),
]
PARAMETROS = [
    ("IVA", Decimal("0.19"), "IVA general sobre servicios."),
    ("RTE_FTE", Decimal("0.04"), "Retención en la fuente por servicios. Base mínima por confirmar con la contadora."),
    ("RTE_ICA", Decimal("0.00966"), "ReteICA 9,66 por mil (valor usado en la cotización). Confirmar con la contadora."),
]


def crear(apps, schema_editor):
    Categoria = apps.get_model("catalogos", "CategoriaConcepto")
    Cuenta = apps.get_model("catalogos", "CuentaBancaria")
    Parametro = apps.get_model("catalogos", "ParametroTributario")
    for codigo, nombre, orden in CATEGORIAS:
        Categoria.objects.update_or_create(codigo=codigo, defaults={"nombre": nombre, "orden": orden})
    for codigo, nombre, entidad in CUENTAS:
        Cuenta.objects.update_or_create(codigo=codigo, defaults={"nombre": nombre, "entidad": entidad})
    for codigo, pct, notas in PARAMETROS:
        Parametro.objects.update_or_create(
            codigo=codigo, vigente_desde=datetime.date(2026, 1, 1), defaults={"porcentaje": pct, "notas": notas}
        )


def borrar(apps, schema_editor):
    apps.get_model("catalogos", "ParametroTributario").objects.all().delete()
    apps.get_model("catalogos", "CuentaBancaria").objects.all().delete()
    apps.get_model("catalogos", "CategoriaConcepto").objects.all().delete()


class Migration(migrations.Migration):
    dependencies = [("catalogos", "0002_initial")]
    operations = [migrations.RunPython(crear, borrar)]
