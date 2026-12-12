"""Salud del servicio y autenticación por sesión (cookie HttpOnly + CSRF)."""

from django.contrib.auth import authenticate, login, logout
from django.db import connection
from django.middleware.csrf import get_token
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status, viewsets
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .models import Empresa
from .permissions import PermisosDeModelo
from .serializers import EmpresaSerializer, LoginSerializer, UsuarioActualSerializer


class SaludView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        return Response({"estado": "ok", "base_de_datos": "ok"})


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    """El frontend lo llama al iniciar para recibir la cookie csrftoken."""

    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


class IntentosPorEquipo(SimpleRateThrottle):
    """Límite de intentos de ingreso desde una misma conexión (P-28): frena a quien prueba muchas claves."""

    scope = "login_equipo"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class IntentosPorUsuario(SimpleRateThrottle):
    """Bloqueo de un usuario tras más de 6 intentos fallidos, venga de donde venga (D-24, P-28).

    A diferencia del límite por equipo, solo cuentan los intentos fallidos (los registra `LoginView`)
    y un ingreso correcto los borra.
    """

    scope = "login_usuario"

    def get_cache_key(self, request, view):
        usuario = str(request.data.get("username", "")).strip().lower() if hasattr(request, "data") else ""
        return self.cache_format % {"scope": self.scope, "ident": usuario} if usuario else None

    def _historial(self, request, view):
        self.key = self.get_cache_key(request, view)
        if self.key is None:
            return False
        self.history = self.cache.get(self.key, [])
        self.now = self.timer()
        while self.history and self.history[-1] <= self.now - self.duration:
            self.history.pop()
        return True

    def allow_request(self, request, view):
        if self.rate is None or not self._historial(request, view):
            return True
        if len(self.history) >= self.num_requests:
            return self.throttle_failure()
        return True

    def registrar_fallo(self, request, view):
        if self.rate is not None and self._historial(request, view):
            self.history.insert(0, self.now)
            self.cache.set(self.key, self.history, self.duration)

    def olvidar(self, request, view):
        clave = self.get_cache_key(request, view)
        if clave:
            self.cache.delete(clave)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    """Exige CSRF también sin sesión (DRF solo lo exige a usuarios autenticados)."""

    permission_classes = [AllowAny]
    throttle_classes = [IntentosPorEquipo, IntentosPorUsuario]

    def post(self, request):
        datos = LoginSerializer(data=request.data)
        datos.is_valid(raise_exception=True)
        usuario = authenticate(request, **datos.validated_data)
        if usuario is None:
            IntentosPorUsuario().registrar_fallo(request, self)
            return Response({"detail": "Usuario o contraseña incorrectos."}, status=status.HTTP_400_BAD_REQUEST)
        IntentosPorUsuario().olvidar(request, self)
        login(request, usuario)
        return Response(UsuarioActualSerializer(usuario).data)


class LogoutView(APIView):
    """Cerrar sesión nunca falla: si la sesión ya había vencido, simplemente no hay nada que cerrar."""

    permission_classes = [AllowAny]

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class UsuarioActualView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UsuarioActualSerializer(request.user).data)


class EmpresaViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Empresa.objects.filter(activo=True)
    serializer_class = EmpresaSerializer
    permission_classes = [PermisosDeModelo]
    pagination_class = None
