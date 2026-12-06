from django.contrib import admin

from .models import Cliente, ContactoCliente, Proveedor, ProveedorDatosSensibles


class ContactoInline(admin.TabularInline):
    model = ContactoCliente
    extra = 0


@admin.register(Cliente)
class ClienteAdmin(admin.ModelAdmin):
    list_display = ["nombre", "numero_documento", "dias_pago", "activo"]
    search_fields = ["nombre", "razon_social", "numero_documento"]
    inlines = [ContactoInline]


@admin.register(Proveedor)
class ProveedorAdmin(admin.ModelAdmin):
    list_display = ["nombre", "condicion_pago", "dias_credito", "activo"]
    search_fields = ["nombre", "numero_documento"]


# Los datos sensibles se administran aparte; el acceso lo controla el permiso del modelo.
admin.site.register(ProveedorDatosSensibles)
