"""Producción / sitio de demostración publicado.

Todo valor sensible llega por variables de entorno; aquí no hay credenciales.
Hoy se usa para el sitio de demostración en Render (ver docs/DEPLOY.md). El hosting definitivo
con dominio propio sigue pendiente (D-05 / P-05 en docs/DECISIONS.md).
"""

from .base import *  # noqa: F403
from .base import BASE_DIR, MIDDLEWARE, env

DEBUG = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = env.bool("DJANGO_SECURE_SSL_REDIRECT", default=True)
# /api/v1/salud/ la consulta el proveedor por HTTP interno para saber si el servicio está vivo.
SECURE_REDIRECT_EXEMPT = [r"^api/v1/salud/$"]
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = env.int("DJANGO_SECURE_HSTS_SECONDS", default=60 * 60 * 24 * 30)
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

# Render entrega el dominio público en esta variable; se agrega solo para no escribirlo a mano.
_host_render = env("RENDER_EXTERNAL_HOSTNAME", default="")
if _host_render:
    ALLOWED_HOSTS = [*ALLOWED_HOSTS, _host_render]  # noqa: F405
    CSRF_TRUSTED_ORIGINS = [*CSRF_TRUSTED_ORIGINS, f"https://{_host_render}"]  # noqa: F405

# Archivos estáticos servidos por WhiteNoise (sin servidor aparte).
MIDDLEWARE = [MIDDLEWARE[0], "whitenoise.middleware.WhiteNoiseMiddleware", *MIDDLEWARE[1:]]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# La app React ya compilada (frontend/dist). WhiteNoise sirve sus archivos (/assets/...) y
# config.urls entrega index.html para las rutas de la app (ver config/spa.py).
FRONTEND_DIST_DIR = env.path("FRONTEND_DIST_DIR", default=BASE_DIR.parent / "frontend" / "dist")
WHITENOISE_ROOT = FRONTEND_DIST_DIR

# La documentación de la API solo para usuarios con sesión (nada público salvo salud y login).
SPECTACULAR_SETTINGS = {
    **SPECTACULAR_SETTINGS,  # noqa: F405
    "SERVE_PERMISSIONS": ["rest_framework.permissions.IsAuthenticated"],
}
