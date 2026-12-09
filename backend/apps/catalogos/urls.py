from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("categorias", views.CategoriaConceptoViewSet, basename="categoria")
router.register("cuentas", views.CuentaBancariaViewSet, basename="cuenta")
router.register("parametros-tributarios", views.ParametroTributarioViewSet, basename="parametro-tributario")

urlpatterns = router.urls
