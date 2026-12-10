from django.contrib import admin

from .models import Recaudo, RecaudoAplicacion


class AplicacionInline(admin.TabularInline):
    model = RecaudoAplicacion
    extra = 0


@admin.register(Recaudo)
class RecaudoAdmin(admin.ModelAdmin):
    list_display = ["cliente", "fecha", "valor_recibido", "medio", "cuenta"]
    list_filter = ["empresa", "medio", "cuenta"]
    inlines = [AplicacionInline]
