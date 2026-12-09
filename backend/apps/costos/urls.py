from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("costos", views.CostoViewSet, basename="costo")
router.register("pagos-proveedor", views.PagoProveedorViewSet, basename="pago-proveedor")

urlpatterns = router.urls
