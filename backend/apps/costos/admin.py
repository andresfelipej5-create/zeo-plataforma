from django.contrib import admin

from .models import CostoProyecto, PagoProveedor, PagoProveedorAplicacion


class AplicacionInline(admin.TabularInline):
    model = PagoProveedorAplicacion
    extra = 0


@admin.register(CostoProyecto)
class CostoProyectoAdmin(admin.ModelAdmin):
    list_display = ["proveedor", "proyecto", "categoria", "valor", "fecha", "activo"]
    list_filter = ["empresa", "categoria", "activo"]
    search_fields = ["proveedor__nombre", "proyecto__cliente__nombre"]


@admin.register(PagoProveedor)
class PagoProveedorAdmin(admin.ModelAdmin):
    list_display = ["proveedor", "fecha", "valor", "cuenta", "activo"]
    inlines = [AplicacionInline]
