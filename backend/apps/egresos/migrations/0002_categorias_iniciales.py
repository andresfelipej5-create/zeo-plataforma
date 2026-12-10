"""Categorías de egreso iniciales (E10-1), tomadas de los tipos de pago de la hoja EGRESOS MES (roadmap, etapa 10).

- Arriendo y servicios quedan marcados como gasto fijo: son los que aparecen en GASTOS FIJOS MES. El Administrador
  puede cambiar la marca y agregar o desactivar categorías desde /admin/.
- «Proveedores sin un trabajo» es para pagos a proveedores que no son el costo de un proyecto (Q-37); el pago de un
  costo de un trabajo se registra en Cartera › Por pagar, no aquí.
- «Retiros personales»: TODO(P-48) falta confirmar con el cliente si esos egresos se registran como retiros del socio.
  Mientras tanto la categoría existe para no mezclarlos con los gastos de la empresa; si la respuesta es otra, se
  desactiva.

Idempotente (update_or_create por código). Al deshacer, borra solo las categorías sin egresos.
"""

from django.db import migrations

CATEGORIAS = [
    # (código, nombre, descripción, es_gasto_fijo)
    ("IMPUESTOS", "Impuestos", "IVA, retenciones, renta, ICA y otros pagos a la DIAN o al municipio.", False),
    ("NOMINA", "Nómina y seguridad social", "Salarios, prestaciones, salud, pensión y ARL.", False),
    ("CONTABILIDAD", "Contabilidad", "Honorarios de la contadora y trámites contables.", False),
    ("ARRIENDO", "Arriendo", "Arriendo de la oficina o del estudio.", True),
    ("SERVICIOS", "Servicios", "Servicios públicos, internet, telefonía y suscripciones.", True),
    ("COMPRAS", "Compras", "Equipos, materiales y otras compras de la empresa.", False),
    ("CREDITOS", "Créditos y tarjetas", "Cuotas de créditos, tarjetas de crédito e intereses.", False),
    (
        "PROVEEDORES",
        "Proveedores sin un trabajo",
        "Pagos a proveedores que no son el costo de un trabajo. El costo de un trabajo se paga en Cartera.",
        False,
    ),
    ("RETIROS", "Retiros personales", "Dinero de la empresa usado en gastos personales del socio.", False),
    ("OTROS", "Otros", "Lo que no encaja en ninguna otra categoría.", False),
]


def crear(apps, schema_editor):
    Categoria = apps.get_model("egresos", "CategoriaEgreso")
    for orden, (codigo, nombre, descripcion, fijo) in enumerate(CATEGORIAS, start=1):
        Categoria.objects.update_or_create(
            codigo=codigo,
            defaults={"nombre": nombre, "descripcion": descripcion, "es_gasto_fijo": fijo, "orden": orden * 10},
        )


def borrar(apps, schema_editor):
    Categoria = apps.get_model("egresos", "CategoriaEgreso")
    codigos = [c[0] for c in CATEGORIAS]
    Categoria.objects.filter(codigo__in=codigos, egresos__isnull=True).delete()


class Migration(migrations.Migration):
    dependencies = [("egresos", "0001_initial")]
    operations = [migrations.RunPython(crear, borrar)]
