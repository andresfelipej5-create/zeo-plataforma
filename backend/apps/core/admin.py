from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Empresa, Usuario

admin.site.register(Usuario, UserAdmin)


@admin.register(Empresa)
class EmpresaAdmin(admin.ModelAdmin):
    list_display = ["codigo", "nombre", "tipo_persona", "responsable_iva", "activo"]
