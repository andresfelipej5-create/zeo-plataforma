from rest_framework.routers import SimpleRouter

from .views import CuentaPorCobrarViewSet, RecaudoViewSet

router = SimpleRouter()
router.register("recaudos", RecaudoViewSet, basename="recaudo")
router.register("cuentas-por-cobrar", CuentaPorCobrarViewSet, basename="cuenta-por-cobrar")

urlpatterns = router.urls
