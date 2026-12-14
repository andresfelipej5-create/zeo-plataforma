from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from config.spa import app_react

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

# Sitio publicado: Django también entrega la app React (todo lo que no sea API, admin ni estáticos).
if getattr(settings, "FRONTEND_DIST_DIR", None):
    urlpatterns.append(re_path(r"^(?!api/|admin/|static/).*$", app_react, name="app-react"))
