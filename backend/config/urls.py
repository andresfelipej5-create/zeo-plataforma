from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

# Cada módulo publica sus rutas bajo /api/v1/ (recursos en plural y en español).
API_V1 = [
    path("", include("apps.core.urls")),
    path("", include("apps.catalogos.urls")),
    path("", include("apps.terceros.urls")),
    path("", include("apps.cotizaciones.urls")),
    path("", include("apps.proyectos.urls")),
    path("", include("apps.costos.urls")),
    path("", include("apps.facturacion.urls")),
    path("", include("apps.recaudos.urls")),
    path("", include("apps.egresos.urls")),
    path("", include("apps.reportes.urls")),
    path("", include("apps.tributario.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(API_V1)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="api-docs"),
]
