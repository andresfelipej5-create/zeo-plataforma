from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import Empresa, MarcaRevision, Usuario

admin.site.register(Usuario, UserAdmin)


@admin.register(Empresa)
class EmpresaAdmin(admin.ModelAdmin):
    list_display = ["codigo", "nombre", "tipo_persona", "responsable_iva", "activo"]


@admin.register(MarcaRevision)
class MarcaRevisionAdmin(admin.ModelAdmin):
    """Solo consulta: las marcas se ponen y se resuelven con `apps/core/revision.py` (queda quién y cuándo)."""

    list_display = ["motivo", "content_type", "object_id", "resuelta", "creado_en"]
    list_filter = ["resuelta", "motivo", "content_type"]
    readonly_fields = [f.name for f in MarcaRevision._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
