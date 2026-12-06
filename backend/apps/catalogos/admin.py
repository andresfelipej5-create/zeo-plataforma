from django.contrib import admin

from .models import CategoriaConcepto, CuentaBancaria, ParametroTributario

admin.site.register(CategoriaConcepto, list_display=["codigo", "nombre", "orden", "activo"])
admin.site.register(CuentaBancaria, list_display=["codigo", "nombre", "entidad", "activo"])
admin.site.register(ParametroTributario, list_display=["codigo", "porcentaje", "base_minima", "vigente_desde"])
