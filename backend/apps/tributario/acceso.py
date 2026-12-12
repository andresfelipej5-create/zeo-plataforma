"""Quién puede ver y cambiar la información tributaria de cada empresa (contribuyente).

Dos llaves, las dos obligatorias:
1. Permiso del módulo (`tributario.view_perfiltributario` para leer; el `add_`/`change_` del modelo para escribir).
2. Acceso a la empresa: el Administrador (o un superusuario) ve todas; cualquier otro usuario, solo las que tenga en
   `AccesoTributario`. Sin acceso no se ve nada (seguro por defecto).

Cada petición indica una sola empresa (`?empresa=ZEO`): el módulo nunca mezcla dos contribuyentes.
"""

from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import SAFE_METHODS, BasePermission

from apps.core.filters import VALORES_AMBAS
from apps.core.models import Empresa
from apps.core.permissions import ROL_ADMINISTRADOR

from .models import AccesoTributario

PERMISO_VER = "tributario.view_perfiltributario"
SIN_ACCESO = "No tienes acceso a la información tributaria de esta empresa."


def ve_todas(usuario) -> bool:
    return usuario.is_superuser or usuario.groups.filter(name=ROL_ADMINISTRADOR).exists()


def empresas_permitidas(usuario):
    qs = Empresa.objects.filter(activo=True)
    if ve_todas(usuario):
        return qs
    return qs.filter(pk__in=AccesoTributario.objects.filter(usuario=usuario).values("empresa_id"))


def puede_ver_empresa(usuario, empresa_id: int) -> bool:
    return empresas_permitidas(usuario).filter(pk=empresa_id).exists()


def empresa_de(request) -> Empresa:
    codigo = (request.query_params.get("empresa") or "").strip().upper()
    if codigo in VALORES_AMBAS:
        raise ValidationError(
            {"empresa": ["Elige una empresa: cada una es un contribuyente distinto y sus impuestos no se mezclan."]}
        )
    empresa = empresas_permitidas(request.user).filter(codigo=codigo).first()
    if empresa is None:
        # Igual respuesta si no existe o si no tiene acceso: no se revela qué empresas hay.
        raise PermissionDenied(SIN_ACCESO)
    return empresa


def exigir_empresa(request, empresa_id: int) -> None:
    """Para objetos que se piden por id (obligación, reserva…): su empresa debe estar entre las permitidas."""
    if not puede_ver_empresa(request.user, empresa_id):
        raise PermissionDenied(SIN_ACCESO)


class PermisoTributario(BasePermission):
    """Leer exige `view_perfiltributario`; escribir, además, el permiso que la vista declare en `permiso_escritura`."""

    message = "No tienes permiso para el control tributario."

    def has_permission(self, request, view):
        usuario = request.user
        if not usuario.is_authenticated or not usuario.has_perm(PERMISO_VER):
            return False
        if request.method in SAFE_METHODS:
            return True
        requerido = getattr(view, "permiso_escritura", None)
        return bool(requerido) and usuario.has_perm(requerido)
