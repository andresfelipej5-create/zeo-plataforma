from django.contrib import admin

from .models import Cotizacion, CotizacionItem


class ItemInline(admin.TabularInline):
    model = CotizacionItem
    extra = 0


@admin.register(Cotizacion)
class CotizacionAdmin(admin.ModelAdmin):
    list_display = ["numero", "empresa", "fecha", "cliente", "estado", "total"]
    list_filter = ["empresa", "estado"]
    search_fields = ["numero", "cliente__nombre", "referencia"]
    inlines = [ItemInline]
