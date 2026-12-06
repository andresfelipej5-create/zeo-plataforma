from django.contrib import admin

from .models import Programacion, Proyecto, ProyectoDesglose


class DesgloseInline(admin.TabularInline):
    model = ProyectoDesglose
    extra = 0


class ProgramacionInline(admin.TabularInline):
    model = Programacion
    extra = 0


@admin.register(Proyecto)
class ProyectoAdmin(admin.ModelAdmin):
    list_display = ["__str__", "empresa", "estado", "fecha_inicio", "valor_neto"]
    list_filter = ["empresa", "estado", "anio", "mes"]
    search_fields = ["cliente__nombre", "referencia", "descripcion"]
    inlines = [DesgloseInline, ProgramacionInline]
