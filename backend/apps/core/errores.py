"""Respuestas de error de la API en español sencillo y con un `codigo` que el frontend entiende.

- `sin_sesion`: la sesión se cerró (venció o nunca se abrió). El frontend lleva a «Ingresar» sin perder la página.
- `csrf`: la protección contra formularios falsos no reconoció la página (suele pasar si estuvo abierta mucho
  tiempo). El frontend pide una llave nueva y reintenta una vez, sin que la persona lo note.
- `demasiados_intentos`: se superó el límite de intentos (p. ej. al ingresar). Dice cuánto esperar.
"""

import math

from django.http import JsonResponse
from django.views import csrf
from rest_framework import exceptions
from rest_framework.views import exception_handler

SIN_SESION = "sin_sesion"
CSRF = "csrf"
DEMASIADOS_INTENTOS = "demasiados_intentos"

MENSAJE_SIN_SESION = "Su sesión se cerró. Ingrese de nuevo para continuar."
MENSAJE_CSRF = "La página llevaba mucho tiempo abierta. Recárguela e intente de nuevo."


def _espera(segundos: float | None) -> str:
    if not segundos:
        return "unos minutos"
    minutos = math.ceil(segundos / 60)
    return "1 minuto" if minutos <= 1 else f"{minutos} minutos"


def manejar_excepcion(exc, context):
    """Igual que el manejador de DRF, con mensajes propios para sesión, CSRF y límite de intentos."""
    respuesta = exception_handler(exc, context)
    if respuesta is None:
        return None
    if isinstance(exc, exceptions.NotAuthenticated | exceptions.AuthenticationFailed):
        respuesta.data = {"detail": MENSAJE_SIN_SESION, "codigo": SIN_SESION}
    elif isinstance(exc, exceptions.PermissionDenied) and str(exc.detail).startswith("CSRF Failed"):
        respuesta.data = {"detail": MENSAJE_CSRF, "codigo": CSRF}
    elif isinstance(exc, exceptions.Throttled):
        respuesta.data = {
            "detail": f"Demasiados intentos seguidos. Espere {_espera(exc.wait)} e intente de nuevo.",
            "codigo": DEMASIADOS_INTENTOS,
        }
    return respuesta


def csrf_fallido(request, reason=""):
    """CSRF_FAILURE_VIEW: en la API responde JSON en español; el admin conserva la página de Django."""
    if not request.path.startswith("/api/"):
        return csrf.csrf_failure(request, reason)
    return JsonResponse({"detail": MENSAJE_CSRF, "codigo": CSRF}, status=403)
