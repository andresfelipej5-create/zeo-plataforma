"""Admin del control tributario: reglas, calendario oficial y accesos (lo administra el Administrador)."""

from django.contrib import admin

from .models import AccesoTributario, ObligacionTributaria, PerfilTributario, ReglaTributaria, VencimientoOficial


@admin.register(ReglaTributaria)
class ReglaTributariaAdmin(admin.ModelAdmin):
    list_display = ("codigo", "impuesto", "concepto", "jurisdiccion", "valor", "unidad", "vigente_desde",
                    "vigente_hasta", "estado", "version")  # fmt: skip
    list_filter = ("impuesto", "estado")
    search_fields = ("codigo", "nombre", "fuente_normativa")


@admin.register(VencimientoOficial)
class VencimientoOficialAdmin(admin.ModelAdmin):
    list_display = ("impuesto", "periodicidad", "periodo_inicio", "periodo_fin", "cuota", "digitos", "fecha_limite",
                    "jurisdiccion", "estado")  # fmt: skip
    list_filter = ("impuesto", "periodicidad", "jurisdiccion", "estado")


@admin.register(AccesoTributario)
class AccesoTributarioAdmin(admin.ModelAdmin):
    list_display = ("usuario", "empresa")


@admin.register(PerfilTributario)
class PerfilTributarioAdmin(admin.ModelAdmin):
    list_display = ("empresa", "regimen", "periodicidad_iva", "agente_retenedor", "responsable_ica")


@admin.register(ObligacionTributaria)
class ObligacionTributariaAdmin(admin.ModelAdmin):
    list_display = ("nombre", "empresa", "impuesto", "fecha_vencimiento", "estado", "activo")
    list_filter = ("impuesto", "estado", "empresa")
