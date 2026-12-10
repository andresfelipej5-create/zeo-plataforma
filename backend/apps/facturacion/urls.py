from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("documentos-cobro", views.DocumentoViewSet, basename="documento-cobro")

urlpatterns = router.urls
