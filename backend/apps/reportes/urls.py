from django.urls import path

from .views import MovimientosView, PorCobrarView, PorPagarView, ResumenCarteraView

urlpatterns = [
    path("cartera/resumen/", ResumenCarteraView.as_view(), name="cartera-resumen"),
    path("cartera/por-cobrar/", PorCobrarView.as_view(), name="cartera-por-cobrar"),
    path("cartera/por-pagar/", PorPagarView.as_view(), name="cartera-por-pagar"),
    path("cartera/movimientos/", MovimientosView.as_view(), name="cartera-movimientos"),
]
