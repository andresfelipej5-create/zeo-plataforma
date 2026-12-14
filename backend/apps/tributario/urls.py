from django.urls import path

from . import views as v

P = "tributario/"

urlpatterns = [
    path(f"{P}empresas/", v.EmpresasView.as_view(), name="tributario-empresas"),
    path(f"{P}tablero/", v.TableroView.as_view(), name="tributario-tablero"),
    path(f"{P}iva/", v.IvaView.as_view(), name="tributario-iva"),
    path(f"{P}retenciones/", v.RetencionesView.as_view(), name="tributario-retenciones"),
    path(f"{P}otros/", v.OtrosImpuestosView.as_view(), name="tributario-otros"),
    path(f"{P}calendario/", v.CalendarioView.as_view(), name="tributario-calendario"),
    path(f"{P}historico/", v.HistoricoView.as_view(), name="tributario-historico"),
    path(f"{P}reglas/", v.ReglasView.as_view(), name="tributario-reglas"),
    path(f"{P}alertas/", v.AlertasView.as_view(), name="tributario-alertas"),
    path(f"{P}alertas/revisar/", v.RevisarAlertaView.as_view(), name="tributario-alerta-revisar"),
    path(f"{P}simulacion/", v.SimulacionView.as_view(), name="tributario-simulacion"),
    path(f"{P}egresos-impuestos/", v.EgresosImpuestosView.as_view(), name="tributario-egresos-impuestos"),
    path(f"{P}exportar/", v.ExportarView.as_view(), name="tributario-exportar"),
    path(f"{P}perfil/", v.PerfilView.as_view(), name="tributario-perfil"),
    path(f"{P}perfil/tarifa-ica/", v.TarifaIcaView.as_view(), name="tributario-tarifa-ica"),
    path(f"{P}obligaciones/", v.ObligacionesView.as_view(), name="tributario-obligaciones"),
    path(f"{P}obligaciones/generar/", v.GenerarObligacionesView.as_view(), name="tributario-generar"),
    path(f"{P}obligaciones/<int:pk>/", v.ObligacionView.as_view(), name="tributario-obligacion"),
    path(f"{P}obligaciones/<int:pk>/declarar/", v.DeclararView.as_view(), name="tributario-declarar"),
    path(f"{P}obligaciones/<int:pk>/pagos/", v.PagarView.as_view(), name="tributario-pagar"),
    path(f"{P}obligaciones/<int:pk>/por-verificar/", v.PorVerificarView.as_view(), name="tributario-por-verificar"),
    path(f"{P}obligaciones/<int:pk>/anular/", v.AnularObligacionView.as_view(), name="tributario-anular-obligacion"),
    path(f"{P}pagos/<int:pk>/anular/", v.AnularPagoView.as_view(), name="tributario-anular-pago"),
    path(f"{P}reservas/", v.ReservasView.as_view(), name="tributario-reservas"),
    path(f"{P}reservas/<int:pk>/movimientos/", v.MovimientosView.as_view(), name="tributario-movimientos"),
    path(f"{P}movimientos/<int:pk>/anular/", v.AnularMovimientoView.as_view(), name="tributario-anular-movimiento"),
    path(f"{P}compras/<int:pk>/revisar/", v.RevisarCompraView.as_view(), name="tributario-revisar-compra"),
    path(
        f"{P}retenciones-recibidas/<int:pk>/verificar/",
        v.VerificarRetencionView.as_view(),
        name="tributario-verificar-retencion",
    ),  # fmt: skip
    path(f"{P}pagos-recibidos/<int:pk>/reparto-iva/", v.RepartoIvaView.as_view(), name="tributario-reparto-iva"),
]
