"""Entrega la app React compilada cuando Django la sirve (sitio publicado).

En desarrollo no se usa: Vite sirve el frontend y reenvía /api y /admin a Django.
"""

from pathlib import Path

from django.conf import settings
from django.http import HttpResponse, HttpResponseNotFound


def app_react(request):
    """Devuelve frontend/dist/index.html; React Router decide qué pantalla mostrar."""
    indice = Path(settings.FRONTEND_DIST_DIR) / "index.html"
    if not indice.is_file():
        return HttpResponseNotFound("La aplicación web no está compilada.")
    respuesta = HttpResponse(indice.read_text(encoding="utf-8"), content_type="text/html; charset=utf-8")
    respuesta["Cache-Control"] = "no-cache"
    return respuesta
