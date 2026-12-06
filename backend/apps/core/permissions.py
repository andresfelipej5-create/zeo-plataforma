"""Permisos reutilizables. Los roles son Grupos de Django (ver docs/SECURITY.md)."""

from rest_framework.permissions import SAFE_METHODS, DjangoModelPermissions

ROL_ADMINISTRADOR = "Administrador"
ROL_OPERACION = "Operación"
ROL_CONTABILIDAD = "Contabilidad"
ROLES = (ROL_ADMINISTRADOR, ROL_OPERACION, ROL_CONTABILIDAD)


class PermisosDeModelo(DjangoModelPermissions):
    """Exige también el permiso 'view' para leer (DRF por defecto no lo exige)."""

    perms_map = {
        **DjangoModelPermissions.perms_map,
        "GET": ["%(app_label)s.view_%(model_name)s"],
        "HEAD": ["%(app_label)s.view_%(model_name)s"],
    }


def es_solo_lectura(request):
    return request.method in SAFE_METHODS
