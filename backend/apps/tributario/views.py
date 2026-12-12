"""API del control tributario (`/api/v1/tributario/…`). Todas las rutas piden una sola empresa (`?empresa=ZEO`) y
validan las dos llaves de `acceso.py`. Las vistas solo validan, llaman a `services`/`analisis` y responden."""

import datetime

from django.core.exceptions import ValidationError as ErrorDjango
from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers as drf
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.catalogos.models import CuentaBancaria
from apps.core.formato import montos_a_texto
from apps.egresos.models import Egreso, FacturaEgreso
from apps.recaudos.models import RecaudoAplicacion

from . import analisis, calculos, exportar, obligaciones, reglas, services
from . import serializers as s
from .acceso import PermisoTributario, empresa_de, empresas_permitidas, exigir_empresa
from .models import MovimientoReserva, ObligacionTributaria, PagoObligacion, ReservaTributaria
from .perfil import RESPONSABILIDADES_RUT, obligaciones_aplicables, perfil_de
from .periodos import periodos_entre


def _entrada(serializer_cls, data):
    entrada = serializer_cls(data=data)
    entrada.is_valid(raise_exception=True)
    return entrada.validated_data


def _parametros(request):
    return {k: v for k, v in request.query_params.items() if v != "" and k != "empresa"}


class Vista(APIView):
    permission_classes = [PermisoTributario]
    permiso_escritura: str | None = None

    def handle_exception(self, exc):
        # Los servicios validan con el ValidationError de Django: aquí se convierte en un 400 con el mensaje.
        if isinstance(exc, ErrorDjango):
            detalle = exc.message_dict if hasattr(exc, "error_dict") else {"detail": " ".join(exc.messages)}
            exc = drf.ValidationError(detalle)
        return super().handle_exception(exc)

    def responder(self, datos, estado=200):
        return Response(montos_a_texto(datos), status=estado)


# --- Lectura ----------------------------------------------------------------------------------------------------------


class EmpresasView(Vista):
    """Las empresas que la persona puede ver en el control tributario, con lo que le falta a su perfil."""

    def get(self, request):
        datos = []
        for e in empresas_permitidas(request.user):
            perfil = perfil_de(e)
            falta = [f for o in obligaciones_aplicables(e, perfil) for f in o["falta"]]
            datos.append(
                {
                    "codigo": e.codigo,
                    "nombre": e.nombre,
                    "tipo_persona": e.tipo_persona,
                    "responsable_iva": e.responsable_iva,
                    "perfil_creado": perfil.pk is not None,
                    "faltantes": len(set(falta)),
                }
            )
        return self.responder(datos)


class TableroView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Rango, _parametros(request))
        hoy = timezone.localdate()
        return self.responder(analisis.tablero(empresa, r["desde"], r["hasta"], hoy, request.user))


class IvaView(Vista):
    """Todo el IVA del rango: generado, recaudado, por cobrar, descontable y la cuenta de cada periodo legal."""

    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Rango, _parametros(request))
        perfil = perfil_de(empresa)
        periodicidad = perfil.periodicidad_iva or "BIMESTRAL"
        periodos = [obligaciones.cuenta_iva(empresa, p) for p in periodos_entre(r["desde"], r["hasta"], periodicidad)]
        return self.responder(
            {
                "aplica": empresa.responsable_iva,
                "periodicidad": perfil.periodicidad_iva,
                "periodicidad_supuesta": not perfil.periodicidad_iva,
                "generado": calculos.iva_generado(empresa, r["desde"], r["hasta"]),
                "recaudado": calculos.iva_recaudado(empresa, r["desde"], r["hasta"]),
                "por_recaudar": calculos.iva_por_recaudar(empresa),
                "descontable": calculos.iva_descontable(empresa, r["desde"], r["hasta"]),
                "periodos": periodos,
            }
        )


class RetencionesView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Rango, _parametros(request))
        hoy = timezone.localdate()
        pend = [o for o in obligaciones.pendientes(empresa, hoy) if o["impuesto"] in ("RETEFUENTE", "RETEICA")]
        return self.responder(
            {
                "recibidas": calculos.retenciones_recibidas(empresa, r["desde"], r["hasta"]),
                "practicadas": calculos.retenciones_practicadas(empresa, r["desde"], r["hasta"]),
                "por_pagar": sum((o["saldo"] for o in pend), calculos.CERO),
                "obligaciones": pend,
                "agente_retenedor": perfil_de(empresa).agente_retenedor,
            }
        )


class OtrosImpuestosView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        hoy = timezone.localdate()
        qs = (
            ObligacionTributaria.objects.filter(empresa=empresa, activo=True)
            .exclude(impuesto__in=("IVA", "RETEFUENTE"))
            .filter(periodo_fin__gte=datetime.date(hoy.year - 1, 1, 1))
            .select_related("empresa", "vencimiento_oficial")
            .prefetch_related("pagos")
        )
        return self.responder(
            {"aplicables": obligaciones_aplicables(empresa), "obligaciones": obligaciones.con_estado(qs, hoy)}
        )


class CalendarioView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Rango, _parametros(request))
        hoy = timezone.localdate()
        return self.responder(
            {"hoy": hoy, "obligaciones": analisis.obligaciones_del_calendario(empresa, r["desde"], r["hasta"], hoy)}
        )


class HistoricoView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Historico, _parametros(request))
        return self.responder(analisis.historico(empresa, r["desde"], r["hasta"], r["agrupacion"]))


class ReglasView(Vista):
    """Las reglas que usa el sistema en una fecha, con su fuente y estado (transparencia)."""

    def get(self, request):
        fecha = _entrada(s.Fecha, _parametros(request))["fecha"]
        return self.responder({"fecha": fecha, "reglas": [r.explicar() for r in reglas.vigentes(fecha)]})


class AlertasView(Vista):
    def get(self, request):
        empresa = empresa_de(request)
        return self.responder(analisis.alertas(empresa, timezone.localdate(), request.user))


class RevisarAlertaView(Vista):
    # Marcar como revisada solo cambia lo que ve esa persona: basta con poder ver el módulo.
    permiso_escritura = "tributario.view_perfiltributario"

    def post(self, request):
        empresa = empresa_de(request)
        datos = _entrada(s.AlertaRevisar, request.data)
        if not datos["clave"].startswith(f"{empresa.codigo}|"):
            raise drf.ValidationError({"clave": "La alerta no es de esta empresa."})
        services.marcar_alerta_revisada(request.user, empresa, datos["clave"])
        return self.responder({"ok": True})


class SimulacionView(Vista):
    permiso_escritura = "tributario.view_perfiltributario"  # no guarda nada: solo calcula

    def post(self, request):
        empresa = empresa_de(request)
        d = _entrada(s.Simulacion, request.data)
        return self.responder(
            analisis.simular(
                empresa,
                hoy=timezone.localdate(),
                meses_base=d["meses_base"],
                horizonte=d["horizonte"],
                crecimiento=d["crecimiento"],
                ventas_mensuales=d.get("ventas_mensuales"),
            )
        )


class EgresosImpuestosView(Vista):
    """Egresos de la categoría «Impuestos» sin enlazar: para registrar un pago sin escribirlo dos veces."""

    def get(self, request):
        empresa = empresa_de(request)
        qs = (
            Egreso.objects.filter(empresa=empresa, activo=True, categoria__codigo="IMPUESTOS")
            .exclude(pago_tributario__activo=True)
            .order_by("-fecha")[:50]
        )
        return self.responder(
            [
                {"id": e.pk, "fecha": e.fecha, "concepto": e.concepto, "valor": e.valor, "beneficiario": e.beneficiario}
                for e in qs
            ]  # fmt: skip
        )


class ExportarView(Vista):
    """Excel con todo el detalle del rango (cada fila con su documento de origen)."""

    def get(self, request):
        empresa = empresa_de(request)
        r = _entrada(s.Rango, _parametros(request))
        contenido = exportar.libro(empresa, r["desde"], r["hasta"], timezone.localdate(), request.user)
        nombre = f"control-tributario-{empresa.codigo}-{r['desde']:%Y%m%d}-{r['hasta']:%Y%m%d}.xlsx"
        respuesta = HttpResponse(
            contenido, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        respuesta["Content-Disposition"] = f'attachment; filename="{nombre}"'
        respuesta["Cache-Control"] = "no-store"
        return respuesta


# --- Perfil -------------------------------------------------------------------------------------------------------


class PerfilView(Vista):
    permiso_escritura = "tributario.change_perfiltributario"

    def _datos(self, empresa):
        perfil = perfil_de(empresa)
        hoy = timezone.localdate()
        return {
            "empresa": {
                "codigo": empresa.codigo,
                "nombre": empresa.nombre,
                "tipo_persona": empresa.tipo_persona,
                "numero_documento": empresa.numero_documento,
                "digito_verificacion": empresa.digito_verificacion,
                "responsable_iva": empresa.responsable_iva,
            },
            "perfil": {
                "creado": perfil.pk is not None,
                **{c: getattr(perfil, c) for c in services.CAMPOS_PERFIL},
                "actualizado_en": perfil.actualizado_en,
            },
            "aplicables": obligaciones_aplicables(empresa, perfil),
            "responsabilidades_conocidas": RESPONSABILIDADES_RUT,
            "uvt": (u.explicar() if (u := reglas.valor_uvt(hoy.year)) else None),
            "umbral_iva_bimestral": (u.explicar() if (u := reglas.regla(reglas.UMBRAL_IVA_BIMESTRAL, hoy)) else None),
        }

    def get(self, request):
        return self.responder(self._datos(empresa_de(request)))

    def put(self, request):
        empresa = empresa_de(request)
        datos = _entrada(s.PerfilEntrada, request.data)
        if ("numero_documento" in datos or "digito_verificacion" in datos) and not request.user.has_perm(
            "core.change_empresa"
        ):
            datos.pop("numero_documento", None)
            datos.pop("digito_verificacion", None)
        services.guardar_perfil(empresa, datos, request.user)
        empresa.refresh_from_db()
        return self.responder(self._datos(empresa))


class TarifaIcaView(Vista):
    permiso_escritura = "tributario.add_reglatributaria"

    def post(self, request):
        empresa = empresa_de(request)
        d = _entrada(s.TarifaIca, request.data)
        regla = services.registrar_tarifa_ica(
            empresa, tarifa_por_mil=d["tarifa_por_mil"], vigente_desde=d["vigente_desde"], fuente=d["fuente"],
            usuario=request.user,
        )  # fmt: skip
        return self.responder({"id": regla.pk, "version": regla.version}, 201)


# --- Obligaciones ---------------------------------------------------------------------------------------------------


def _obligacion(request, pk) -> ObligacionTributaria:
    o = get_object_or_404(ObligacionTributaria.objects.select_related("empresa", "vencimiento_oficial"), pk=pk)
    exigir_empresa(request, o.empresa_id)
    return o


def _detalle_obligacion(o: ObligacionTributaria) -> dict:
    hoy = timezone.localdate()
    o = (
        ObligacionTributaria.objects.select_related("empresa", "vencimiento_oficial")
        .prefetch_related("pagos")
        .get(pk=o.pk)
    )
    fila = obligaciones.con_estado([o], hoy)[0]
    fila["pagos"] = [
        {
            "id": p.pk,
            "fecha": p.fecha,
            "valor": p.valor,
            "referencia": p.referencia,
            "activo": p.activo,
            "egreso": p.egreso_id,
            "desde_reserva": p.movimiento_reserva_id is not None,
        }
        for p in o.pagos.all().order_by("-fecha", "-id")
    ]
    fila["calculo_al_declarar"] = o.calculo_al_declarar
    fila["vencimiento_oficial"] = (
        {
            "fuente": o.vencimiento_oficial.fuente,
            "url": o.vencimiento_oficial.url_fuente,
            "estado": o.vencimiento_oficial.estado,
            "digitos": o.vencimiento_oficial.digitos,
        }  # fmt: skip
        if o.vencimiento_oficial
        else None
    )
    fila["empresa"] = o.empresa.codigo
    return fila


class ObligacionesView(Vista):
    permiso_escritura = "tributario.add_obligaciontributaria"

    def post(self, request):
        empresa = empresa_de(request)
        o = services.crear_obligacion_manual(empresa, _entrada(s.ObligacionManual, request.data), request.user)
        return self.responder(_detalle_obligacion(o), 201)


class GenerarObligacionesView(Vista):
    permiso_escritura = "tributario.add_obligaciontributaria"

    def post(self, request):
        empresa = empresa_de(request)
        d = _entrada(s.Generar, request.data)
        return self.responder(obligaciones.generar(empresa, d["anio"], request.user))


class ObligacionView(Vista):
    permiso_escritura = "tributario.change_obligaciontributaria"

    def get(self, request, pk):
        return self.responder(_detalle_obligacion(_obligacion(request, pk)))

    def patch(self, request, pk):
        o = services.actualizar_obligacion(
            _obligacion(request, pk), _entrada(s.ObligacionCambio, request.data), request.user
        )
        return self.responder(_detalle_obligacion(o))


class DeclararView(Vista):
    permiso_escritura = "tributario.change_obligaciontributaria"

    def post(self, request, pk):
        o = _obligacion(request, pk)
        d = _entrada(s.Declarar, request.data)
        pago = d.get("pago")
        if pago and not request.user.has_perm("tributario.add_pagoobligacion"):
            raise drf.PermissionDenied("No tienes permiso para registrar pagos de impuestos.")
        with transaction.atomic():
            o = services.declarar(
                o,
                valor_declarado=d["valor_declarado"],
                fecha_presentacion=d["fecha_presentacion"],
                numero_formulario=d["numero_formulario"],
                usuario=request.user,
                pago=_datos_pago(request, o, pago) if pago else None,
            )
        return self.responder(_detalle_obligacion(o))


def _datos_pago(request, o, pago: dict) -> dict:
    reserva = egreso = None
    if pago.get("reserva"):
        reserva = get_object_or_404(ReservaTributaria, pk=pago["reserva"], empresa=o.empresa)
    if pago.get("egreso"):
        egreso = get_object_or_404(Egreso, pk=pago["egreso"], empresa=o.empresa)
    return {"valor": pago["valor"], "fecha": pago["fecha"], "referencia": pago.get("referencia", ""),
            "reserva": reserva, "egreso": egreso}  # fmt: skip


class PagarView(Vista):
    permiso_escritura = "tributario.add_pagoobligacion"

    def post(self, request, pk):
        o = _obligacion(request, pk)
        services.registrar_pago(o, usuario=request.user, **_datos_pago(request, o, _entrada(s.Pago, request.data)))
        return self.responder(_detalle_obligacion(o), 201)


class PorVerificarView(Vista):
    permiso_escritura = "tributario.change_obligaciontributaria"

    def post(self, request, pk):
        return self.responder(
            _detalle_obligacion(services.marcar_por_verificar(_obligacion(request, pk), request.user))
        )


class AnularObligacionView(Vista):
    permiso_escritura = "tributario.change_obligaciontributaria"

    def post(self, request, pk):
        services.anular_obligacion(_obligacion(request, pk), request.user)
        return self.responder({"ok": True})


class AnularPagoView(Vista):
    permiso_escritura = "tributario.change_pagoobligacion"

    def post(self, request, pk):
        pago = get_object_or_404(PagoObligacion.objects.select_related("obligacion"), pk=pk)
        exigir_empresa(request, pago.obligacion.empresa_id)
        services.anular_pago(pago, request.user)
        return self.responder(_detalle_obligacion(pago.obligacion))


# --- Reservas -------------------------------------------------------------------------------------------------------


class ReservasView(Vista):
    permiso_escritura = "tributario.add_reservatributaria"

    def get(self, request):
        empresa = empresa_de(request)
        hoy = timezone.localdate()
        pend = obligaciones.pendientes(empresa, hoy)
        return self.responder({**analisis.reservas(empresa, pend), "obligaciones": pend})

    def post(self, request):
        empresa = empresa_de(request)
        d = _entrada(s.ReservaNueva, request.data)
        if d.get("cuenta"):
            d["cuenta"] = get_object_or_404(CuentaBancaria, pk=d["cuenta"], activo=True)
        r = services.crear_reserva(empresa, d, request.user)
        return self.responder({"id": r.pk}, 201)


def _reserva(request, pk) -> ReservaTributaria:
    r = get_object_or_404(ReservaTributaria, pk=pk)
    exigir_empresa(request, r.empresa_id)
    return r


class MovimientosView(Vista):
    permiso_escritura = "tributario.add_movimientoreserva"

    def get(self, request, pk):
        r = _reserva(request, pk)
        movs = r.movimientos.all().select_related("creado_por")
        return self.responder(
            {
                "reserva": {"id": r.pk, "nombre": r.nombre, "tipo": r.tipo, **services.saldo_reserva(r)},
                "movimientos": [
                    {
                        "id": m.pk,
                        "fecha": m.fecha,
                        "tipo": m.tipo,
                        "valor": m.valor,
                        "entrada": m.tipo in MovimientoReserva.ENTRADAS,
                        "descripcion": m.descripcion,
                        "referencia": m.referencia,
                        "activo": m.activo,
                        "motivo_anulacion": m.motivo_anulacion,
                        "es_pago": hasattr(m, "pago_obligacion"),
                        "registrado_por": m.creado_por.get_username() if m.creado_por else "",
                    }
                    for m in movs
                ],
            }
        )

    def post(self, request, pk):
        m = services.registrar_movimiento(_reserva(request, pk), _entrada(s.Movimiento, request.data), request.user)
        return self.responder({"id": m.pk}, 201)


class AnularMovimientoView(Vista):
    permiso_escritura = "tributario.change_movimientoreserva"

    def post(self, request, pk):
        m = get_object_or_404(MovimientoReserva.objects.select_related("reserva"), pk=pk)
        exigir_empresa(request, m.reserva.empresa_id)
        services.anular_movimiento(m, _entrada(s.Anulacion, request.data)["motivo"], request.user)
        return self.responder({"ok": True})


# --- Revisiones -----------------------------------------------------------------------------------------------------


class RevisarCompraView(Vista):
    permiso_escritura = "tributario.add_revisionivacompra"

    def post(self, request, pk):
        factura = get_object_or_404(FacturaEgreso, pk=pk, activo=True)
        exigir_empresa(request, factura.empresa_id)
        d = _entrada(s.RevisionCompra, request.data)
        rev = services.revisar_iva_compra(factura, usuario=request.user, **d)
        return self.responder({"id": rev.pk, "estado": rev.estado})


class VerificarRetencionView(Vista):
    permiso_escritura = "tributario.add_verificacionretencion"

    def post(self, request, pk):
        aplicacion = get_object_or_404(RecaudoAplicacion.objects.select_related("recaudo"), pk=pk)
        exigir_empresa(request, aplicacion.recaudo.empresa_id)
        v = services.verificar_retencion(aplicacion, usuario=request.user, **_entrada(s.Verificacion, request.data))
        return self.responder({"id": v.pk, "estado": v.estado})


class RepartoIvaView(Vista):
    permiso_escritura = "tributario.add_asignacionivarecaudo"

    def post(self, request, pk):
        aplicacion = get_object_or_404(RecaudoAplicacion.objects.select_related("recaudo", "documento"), pk=pk)
        exigir_empresa(request, aplicacion.recaudo.empresa_id)
        a = services.elegir_reparto_iva(aplicacion, _entrada(s.Reparto, request.data)["modo"], request.user)
        return self.responder({"id": a.pk, "modo": a.modo})
