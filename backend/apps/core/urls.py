from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("empresas", views.EmpresaViewSet, basename="empresa")

urlpatterns = [
    path("salud/", views.SaludView.as_view(), name="salud"),
    path("auth/csrf/", views.CsrfView.as_view(), name="auth-csrf"),
    path("auth/login/", views.LoginView.as_view(), name="auth-login"),
    path("auth/logout/", views.LogoutView.as_view(), name="auth-logout"),
    path("auth/yo/", views.UsuarioActualView.as_view(), name="auth-yo"),
    path("", include(router.urls)),
]
