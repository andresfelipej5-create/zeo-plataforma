"""Admin del ETL: aquí se aprueban homologaciones y se registran decisiones (con autor y fecha).

Lo demás (archivos, filas crudas, lotes, staging, vínculos) es de solo lectura: lo escriben los comandos.
"""

from django.contrib import admin, messages
from django.utils import timezone

from .models import (
    ArchivoFuente,
    Decision,
    DeclaracionRetencion,
    FilaCruda,
    Homologacion,
    Lote,
    RegistroStaging,
    VinculoCarga,
)


class SoloLectura(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ArchivoFuente)
class ArchivoFuenteAdmin(SoloLectura):
    list_display = ("codigo", "nombre_original", "sha256", "tamano", "creado_en")


@admin.register(FilaCruda)
class FilaCrudaAdmin(SoloLectura):
    list_display = ("archivo", "hoja", "fila")
    list_filter = ("archivo", "hoja")


@admin.register(Lote)
class LoteAdmin(SoloLectura):
    list_display = ("id", "estado", "fecha_corte", "ensayo_ok", "aprobado_por", "creado_en", "cargado_en")


@admin.register(RegistroStaging)
class RegistroStagingAdmin(SoloLectura):
    list_display = ("lote", "entidad", "clave_natural", "estado")
    list_filter = ("lote", "entidad", "estado")
    search_fields = ("clave_natural",)


@admin.register(VinculoCarga)
class VinculoCargaAdmin(SoloLectura):
    list_display = ("lote", "entidad", "clave_natural", "object_id", "accion", "revertido")
    list_filter = ("lote", "entidad", "accion", "revertido")


@admin.register(Homologacion)
class HomologacionAdmin(admin.ModelAdmin):
    list_display = ("tipo", "texto_ejemplo", "destino_nombre", "referencia", "estado", "regla", "apariciones")
    list_filter = ("tipo", "estado", "regla")
    search_fields = ("texto_normalizado", "destino_nombre")
    readonly_fields = ("texto_normalizado", "texto_ejemplo", "regla", "apariciones", "aprobado_por", "aprobado_en")
    fields = ("tipo", *readonly_fields, "destino_nombre", "referencia", "destino_id", "estado")
    actions = ["aprobar"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        if obj.estado == Homologacion.Estado.APROBADA and obj.aprobado_en is None:
            obj.aprobado_por, obj.aprobado_en = request.user, timezone.now()
        if obj.estado != Homologacion.Estado.APROBADA:
            obj.aprobado_por, obj.aprobado_en = None, None
        obj.actualizado_por = request.user
        super().save_model(request, obj, form, change)

    @admin.action(description="Aprobar las homologaciones seleccionadas (como están propuestas)")
    def aprobar(self, request, queryset):
        n = queryset.exclude(estado=Homologacion.Estado.APROBADA).update(
            estado=Homologacion.Estado.APROBADA,
            aprobado_por=request.user,
            aprobado_en=timezone.now(),
            actualizado_por=request.user,
        )
        self.message_user(request, f"{n} homologaciones aprobadas.", messages.SUCCESS)


@admin.register(DeclaracionRetencion)
class DeclaracionRetencionAdmin(admin.ModelAdmin):
    """Lo declarado en el formulario 350 (C-16). Se corrige registrando el mismo mes otra vez; no se borra."""

    list_display = ("empresa", "periodo", "concepto", "valor", "fuente", "actualizado_por", "actualizado_en")
    list_filter = ("empresa", "concepto")
    fields = ("empresa", "periodo", "concepto", "valor", "fuente")

    def has_delete_permission(self, request, obj=None):
        return False

    def get_readonly_fields(self, request, obj=None):
        return ("empresa", "periodo", "concepto") if obj else ()

    def save_model(self, request, obj, form, change):
        from .declaraciones import registrar_declaracion

        registrar_declaracion(
            periodo=f"{obj.periodo:%Y-%m}",
            valor=obj.valor,
            fuente=obj.fuente,
            concepto=obj.concepto,
            empresa=obj.empresa.codigo,
            usuario=request.user,
        )


@admin.register(Decision)
class DecisionAdmin(admin.ModelAdmin):
    list_display = ("clave_natural", "campo", "valor", "vigente", "creado_por", "creado_en")
    list_filter = ("campo", "vigente")
    search_fields = ("clave_natural", "justificacion")
    fields = ("clave_natural", "campo", "valor", "justificacion", "vigente")

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False  # una decisión no se edita: se registra otra (la anterior deja de estar vigente)

    def save_model(self, request, obj, form, change):
        from .decisiones import registrar_decision

        registrar_decision(
            clave=obj.clave_natural,
            campo=obj.campo,
            valor=obj.valor,
            justificacion=obj.justificacion,
            usuario=request.user,
        )
