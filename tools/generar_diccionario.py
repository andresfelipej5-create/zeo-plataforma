"""Genera el diccionario de datos (markdown) desde los modelos de Django.

Uso (desde backend/ con el entorno activo):
    python ../tools/generar_diccionario.py > ../docs/_diccionario_generado.md
Luego copie la sección actualizada a docs/DATABASE.md. Así el diccionario nunca se desfasa del código.
"""

import os
import sys

sys.path.insert(0, os.getcwd())
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")
import django  # noqa: E402

django.setup()
from django.apps import apps  # noqa: E402
from django.db import models  # noqa: E402

APPS = [
    "core",
    "catalogos",
    "terceros",
    "cotizaciones",
    "proyectos",
    "costos",
    "facturacion",
    "recaudos",
    "egresos",
    "tributario",
    "migracion",
]
AUDITORIA = {"creado_en", "actualizado_en", "creado_por", "actualizado_por"}


def tipo(f):
    if isinstance(f, models.ForeignKey):
        return f"FK → {f.related_model._meta.db_table}"
    if isinstance(f, models.OneToOneField):
        return f"1:1 → {f.related_model._meta.db_table}"
    t = f.db_type(django.db.connection) or f.get_internal_type()
    return t


for app in APPS:
    for m in apps.get_app_config(app).get_models():
        meta = m._meta
        print(f"#### `{meta.db_table}` ({meta.object_name})\n")
        doc = (m.__doc__ or "").strip().split("\n\n")[0].replace("\n", " ")
        if doc and not doc.startswith(meta.object_name + "("):
            print(f"{doc}\n")
        print("| Campo | Tipo | Nulo | Descripción / reglas |\n|---|---|---|---|")
        for f in meta.get_fields():
            if not f.concrete or f.auto_created and not f.primary_key:
                continue
            if f.name in AUDITORIA and app != "core":
                continue
            if isinstance(f, models.ManyToManyField):
                print(f"| {f.name} | M:N → {f.related_model._meta.db_table} | — | {f.help_text} |")
                continue
            extra = []
            if f.primary_key:
                extra.append("PK")
            if getattr(f, "unique", False) and not f.primary_key:
                extra.append("único")
            if f.choices:
                extra.append("valores: " + ", ".join(str(c[0]) for c in f.choices))
            if f.has_default() and not callable(f.default):
                extra.append(f"defecto {f.default!r}")
            if f.help_text:
                extra.append(str(f.help_text))
            print(f"| {f.column} | {tipo(f)} | {'sí' if f.null else 'no'} | {'; '.join(extra)} |")
        cons = [c.name for c in meta.constraints]
        idx = [", ".join(i.fields) for i in meta.indexes]
        if cons:
            print(f"\nRestricciones: {', '.join('`' + c + '`' for c in cons)}")
        if idx:
            print(f"\nÍndices adicionales: {'; '.join('(' + i + ')' for i in idx)}")
        print()
