"""Crea o actualiza los grupos de roles y sus permisos. Es idempotente.

Uso: python manage.py configurar_roles

Matriz PROPUESTA (pendiente de validar con Johan, ver docs/SECURITY.md y DECISIONS.md):
- Administrador: todo, incluidos datos sensibles de proveedores.
- Operación: crear/editar/ver todo lo operativo; no borra; no ve datos sensibles.
- Contabilidad: solo lectura de lo operativo; no ve datos sensibles.
- Control tributario (T-67, P-91): Administrador todo; Contabilidad ver, registrar y cambiar (no borra);
  Operación nada (es información sensible). Además, cada usuario que no sea Administrador necesita acceso a la
  empresa (`tributario.AccesoTributario`).
"""

from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand

from apps.core.permissions import ROL_ADMINISTRADOR, ROL_CONTABILIDAD, ROL_OPERACION

APPS_NEGOCIO = [
    "core",
    "catalogos",
    "terceros",
    "cotizaciones",
    "proyectos",
    "costos",
    "facturacion",
    "recaudos",
    "egresos",
]
SENSIBLES = {"proveedordatossensibles"}
SOLO_ADMIN = {"usuario"}


def _permisos(acciones, incluir_sensibles=False):
    qs = Permission.objects.filter(content_type__app_label__in=APPS_NEGOCIO)
    resultado = []
    for p in qs.select_related("content_type"):
        accion, _, modelo = p.codename.partition("_")
        if accion not in acciones:
            continue
        if p.content_type.model in SOLO_ADMIN:
            continue
        if p.content_type.model in SENSIBLES and not incluir_sensibles:
            continue
        resultado.append(p)
    return resultado


def _tributario(acciones):
    """Permisos del control tributario (app aparte: no entra en APPS_NEGOCIO para que Operación no los reciba)."""
    return [
        p
        for p in Permission.objects.filter(content_type__app_label="tributario")
        if p.codename.partition("_")[0] in acciones and p.content_type.model != "accesotributario"
    ]


class Command(BaseCommand):
    help = "Crea los grupos de roles (Administrador, Operación, Contabilidad) con sus permisos."

    def handle(self, *args, **options):
        matriz = {
            ROL_ADMINISTRADOR: _permisos({"view", "add", "change", "delete"}, incluir_sensibles=True)
            + list(Permission.objects.filter(content_type__app_label="core", content_type__model="usuario"))
            # ETL (ETL_ARCHITECTURE.md §8, aprobado en D-36): ver, homologar, decidir y cargar en definitivo.
            + list(Permission.objects.filter(content_type__app_label="migracion"))
            + list(Permission.objects.filter(content_type__app_label="tributario")),
            ROL_OPERACION: _permisos({"view", "add", "change"}),
            ROL_CONTABILIDAD: _permisos({"view"}) + _tributario({"view", "add", "change"}),
        }
        for nombre, permisos in matriz.items():
            grupo, _ = Group.objects.get_or_create(name=nombre)
            grupo.permissions.set(permisos)
            self.stdout.write(f"{nombre}: {len(permisos)} permisos")
        self.stdout.write(self.style.SUCCESS("Roles configurados."))
