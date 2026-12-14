from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("categorias-egreso", views.CategoriaEgresoViewSet, basename="categoria-egreso")
router.register("egresos", views.EgresoViewSet, basename="egreso")
router.register("facturas-egreso", views.FacturaEgresoViewSet, basename="factura-egreso")
router.register("gastos-fijos", views.GastoFijoViewSet, basename="gasto-fijo")

urlpatterns = router.urls
