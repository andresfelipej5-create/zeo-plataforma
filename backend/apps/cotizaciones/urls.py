from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("cotizaciones", views.CotizacionViewSet, basename="cotizacion")

urlpatterns = router.urls
