from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.register("clientes", views.ClienteViewSet, basename="cliente")
router.register("contactos", views.ContactoClienteViewSet, basename="contacto")
router.register("proveedores", views.ProveedorViewSet, basename="proveedor")

urlpatterns = router.urls
