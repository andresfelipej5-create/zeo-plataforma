"""Crea o actualiza los usuarios del sitio de demostración a partir de variables de entorno.

Uso: python manage.py crear_usuarios_demo   (lo corre docker/iniciar.sh en cada arranque)

- ZEO_ADMIN_USUARIO / ZEO_ADMIN_CLAVE: superusuario para Andrés (entra también a /admin).
- ZEO_DEMO_USUARIO / ZEO_DEMO_CLAVE: usuario para que el cliente revise el avance (rol Administrador,
  sin acceso a /admin).

Si una pareja de variables no está definida, ese usuario no se toca. Las claves nunca van en el código.
Es idempotente: si el usuario existe, solo actualiza su clave y permisos.
"""

import os

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management.base import BaseCommand

from apps.core.permissions import ROL_ADMINISTRADOR


class Command(BaseCommand):
    help = "Crea/actualiza los usuarios del sitio de demostración (variables ZEO_ADMIN_* y ZEO_DEMO_*)."

    def handle(self, *args, **options):
        Usuario = get_user_model()
        for prefijo, es_admin in (("ZEO_ADMIN", True), ("ZEO_DEMO", False)):
            nombre = os.environ.get(f"{prefijo}_USUARIO", "").strip()
            clave = os.environ.get(f"{prefijo}_CLAVE", "")
            if not nombre or not clave:
                self.stdout.write(f"{prefijo}: sin variables, se omite.")
                continue
            usuario, creado = Usuario.objects.get_or_create(username=nombre)
            usuario.set_password(clave)
            usuario.is_active = True
            usuario.is_staff = es_admin
            usuario.is_superuser = es_admin
            usuario.save()
            if not es_admin:
                grupo = Group.objects.filter(name=ROL_ADMINISTRADOR).first()
                if grupo:
                    usuario.groups.add(grupo)
            self.stdout.write(f"{prefijo}: usuario '{nombre}' {'creado' if creado else 'actualizado'}.")
