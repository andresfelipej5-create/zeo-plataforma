from django.contrib import admin

from .models import Recaudo, RecaudoAplicacion


class AplicacionInline(admin.TabularInline):
    model = RecaudoAplicacion
    extra = 0


@admin.register(Recaudo)
class RecaudoAdmin(admin.ModelAdmin):
    list_display = ["cliente", "fecha", "valor_recibido", "cuenta"]
    list_filter = ["empresa", "cuenta"]
    inlines = [AplicacionInline]
