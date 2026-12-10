from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("proyectos", views.ProyectoViewSet, basename="proyecto")
router.register("programacion", views.ProgramacionViewSet, basename="programacion")

urlpatterns = router.urls
