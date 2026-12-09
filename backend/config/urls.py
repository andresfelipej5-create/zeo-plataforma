from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from config.spa import app_react

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.core.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="api-docs"),
]

# Sitio publicado: Django también entrega la app React (todo lo que no sea API, admin ni estáticos).
if getattr(settings, "FRONTEND_DIST_DIR", None):
    urlpatterns.append(re_path(r"^(?!api/|admin/|static/).*$", app_react, name="app-react"))
