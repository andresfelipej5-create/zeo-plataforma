from django.contrib import admin

from .models import CategoriaEgreso, Egreso, GastoFijo, GastoFijoMes


class PlanMesInline(admin.TabularInline):
    model = GastoFijoMes
    extra = 0
    fields = ["periodo", "valor_planeado", "origen_importacion"]

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(GastoFijo)
class GastoFijoAdmin(admin.ModelAdmin):
    list_display = ["concepto", "empresa", "categoria", "valor", "dia_pago", "activo"]
    list_filter = ["empresa", "categoria", "activo"]
    search_fields = ["concepto"]
    inlines = [PlanMesInline]

    def has_delete_permission(self, request, obj=None):
        return False  # se desactiva, no se borra


@admin.register(CategoriaEgreso)
class CategoriaEgresoAdmin(admin.ModelAdmin):
    list_display = ["nombre", "codigo", "es_gasto_fijo", "orden", "activo"]
    list_editable = ["es_gasto_fijo", "orden", "activo"]

    def has_delete_permission(self, request, obj=None):
        return False  # se desactiva, no se borra


@admin.register(Egreso)
class EgresoAdmin(admin.ModelAdmin):
    list_display = ["fecha", "empresa", "categoria", "concepto", "valor", "cuenta", "gasto_fijo", "activo"]
    list_filter = ["empresa", "categoria", "activo"]
    raw_id_fields = ["gasto_fijo", "proveedor"]
    search_fields = ["concepto", "beneficiario", "proveedor__nombre", "referencia"]
    date_hierarchy = "fecha"

    def has_delete_permission(self, request, obj=None):
        return False  # se anula, no se borra
