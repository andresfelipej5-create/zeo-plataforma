from django.contrib import admin

from .models import DocumentoCobro


@admin.register(DocumentoCobro)
class DocumentoCobroAdmin(admin.ModelAdmin):
    list_display = ["numero", "empresa", "tipo", "fecha_emision", "fecha_vencimiento", "total", "estado"]
    list_filter = ["empresa", "tipo", "estado"]
    search_fields = ["numero", "proyecto__cliente__nombre"]
