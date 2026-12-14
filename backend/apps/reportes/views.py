"""API de cartera (E6-5): un solo lugar para ver lo que le deben a la empresa y lo que la empresa debe (T-40).

Solo lectura. Todos los endpoints aceptan los mismos filtros (se combinan):
`?empresa=&desde=&hasta=&proyecto=&cliente=&proveedor=&estado=&rango=&q=&orden=`
(`desde`/`hasta`: fecha del documento o del costo; `estado`: VENCIDO, POR_VENCER, AL_DIA, SIN_FECHA, PAGADO;
`rango`: AL_DIA, 1_30, 31_60, 61_90, MAS_90; `orden`: valor, antiguedad, vencimiento).

Egresos (E10-4): «Por pagar» incluye las facturas de proveedores de Egresos solo si la persona puede verlas
(`egresos.view_facturaegreso`), y el flujo incluye los egresos solo con `egresos.view_egreso`.
"""

from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.formato import montos_a_texto
from apps.core.vencimientos import CODIGOS_RANGO, DIAS_POR_VENCER, EstadoPago
from apps.costos import selectors as costos
from apps.costos.models import CostoProyecto
from apps.egresos import selectors as egresos
from apps.egresos.models import FacturaEgreso
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.models import Proyecto
from apps.recaudos.selectors import con_saldo as documentos_con_saldo

from . import rentabilidad, selectors

VER_COBRAR = ("facturacion.view_documentocobro", "recaudos.view_recaudo")
VER_PAGAR = ("costos.view_costoproyecto", "costos.view_pagoproveedor")
VER_FACTURAS_EGRESO = "egresos.view_facturaegreso"
VER_EGRESOS = "egresos.view_egreso"
TOP = 10


class PuedeVer(BasePermission):
    """Exige los permisos de lectura de los módulos que la vista reúne (`permisos` en la vista)."""

    message = "No tienes permiso para ver esta información."

    def has_permission(self, request, view):
        return request.user.has_perms(view.permisos)


class FiltrosCartera(serializers.Serializer):
    empresa = serializers.CharField(required=False, allow_blank=True)
    desde = serializers.DateField(required=False)
    hasta = serializers.DateField(required=False)
    proyecto = serializers.IntegerField(required=False, min_value=1)
    cliente = serializers.IntegerField(required=False, min_value=1)
    proveedor = serializers.IntegerField(required=False, min_value=1)
    estado = serializers.ChoiceField(choices=EstadoPago.TODOS, required=False)
    rango = serializers.ChoiceField(choices=CODIGOS_RANGO, required=False)
    q = serializers.CharField(required=False, allow_blank=True)
    orden = serializers.ChoiceField(choices=selectors.ORDENES, required=False, default="valor")


def leer_filtros(request) -> dict:
    entrada = FiltrosCartera(data={k: v for k, v in request.query_params.items() if v != ""})
    entrada.is_valid(raise_exception=True)
    return dict(entrada.validated_data)


def _lado(items: list[dict], orden: str) -> dict:
    return {
        "totales": selectors.totales(items),
        "edades": selectors.edades(items),
        "top": selectors.por_tercero(items, orden, TOP),
    }


class VistaCartera(APIView):
    permission_classes = [IsAuthenticated, PuedeVer]


class ResumenCarteraView(VistaCartera):
    """Resumen consolidado: los dos lados, el neto, el flujo de 6 meses, la proyección a 30 días y las alertas."""

    permisos = VER_COBRAR + VER_PAGAR

    def get(self, request):
        f = leer_filtros(request)
        hoy = timezone.localdate()
        cobrar = selectors.por_cobrar({**f, "tercero": f.get("cliente")}, hoy)
        pagar = selectors.por_pagar(
            {**f, "tercero": f.get("proveedor")}, hoy, request.user.has_perm(VER_FACTURAS_EGRESO)
        )
        datos = {
            "hoy": hoy,
            "dias_por_vencer": DIAS_POR_VENCER,
            "cobrar": _lado(cobrar, f["orden"]),
            "pagar": _lado(pagar, f["orden"]),
            "flujo": selectors.flujo_mensual(f, hoy, con_egresos=request.user.has_perm(VER_EGRESOS)),
            "proyeccion": selectors.proyeccion(cobrar, pagar, hoy),
            "alertas": selectors.alertas(cobrar, pagar, hoy),
        }
        datos["neto"] = datos["cobrar"]["totales"]["saldo"] - datos["pagar"]["totales"]["saldo"]
        return Response(montos_a_texto(datos))


class LadoCarteraView(VistaCartera):
    """Un lado: tarjetas, edades, ranking completo de terceros y la lista de documentos o costos."""

    lado = ""

    def get(self, request):
        f = leer_filtros(request)
        hoy = timezone.localdate()
        if self.lado == selectors.COBRAR:
            items = selectors.por_cobrar({**f, "tercero": f.get("cliente")}, hoy)
        else:
            items = selectors.por_pagar(
                {**f, "tercero": f.get("proveedor")}, hoy, request.user.has_perm(VER_FACTURAS_EGRESO)
            )
        datos = {
            "hoy": hoy,
            "dias_por_vencer": DIAS_POR_VENCER,
            "totales": selectors.totales(items),
            "edades": selectors.edades(items),
            "terceros": selectors.por_tercero(items, f["orden"]),
            "items": selectors.ordenar(items, f["orden"]),
        }
        return Response(montos_a_texto(datos))


class PorCobrarView(LadoCarteraView):
    lado = selectors.COBRAR
    permisos = VER_COBRAR


class PorPagarView(LadoCarteraView):
    lado = selectors.PAGAR
    permisos = VER_PAGAR


class MovimientosView(VistaCartera):
    """Historial de pagos de un documento (`?lado=COBRAR&id=`), de un costo (`?lado=PAGAR&id=`) o de una factura de
    proveedor de Egresos (`?lado=PAGAR&origen=EGRESO&id=`), con saldo corrido."""

    @property
    def permisos(self):
        if self.request.query_params.get("lado") != selectors.PAGAR:
            return VER_COBRAR
        if self.request.query_params.get("origen") == selectors.EGRESO:
            return (VER_FACTURAS_EGRESO,)
        return VER_PAGAR

    def get(self, request):
        lado = request.query_params.get("lado")
        pk = request.query_params.get("id", "")
        if lado not in (selectors.COBRAR, selectors.PAGAR) or not pk.isdigit():
            raise serializers.ValidationError({"detail": "Indica `lado` (COBRAR o PAGAR) e `id`."})
        hoy = timezone.localdate()
        if lado == selectors.COBRAR:
            doc = get_object_or_404(
                documentos_con_saldo(DocumentoCobro.objects.select_related("empresa", "proyecto__cliente")), pk=pk
            )
            movimientos = selectors.movimientos_documento(doc)
            obligacion = {
                "documento": doc.numero,
                "tercero_nombre": doc.proyecto.cliente.nombre,
                "proyecto_referencia": doc.proyecto.referencia,
                "fecha": doc.fecha_emision,
                "vencimiento": doc.fecha_vencimiento,
                "total": doc.total,
                "saldo": doc.saldo,
                "anulado": doc.estado == DocumentoCobro.Estado.ANULADO,
            }
        elif request.query_params.get("origen") == selectors.EGRESO:
            factura = get_object_or_404(
                egresos.facturas_con_saldo(FacturaEgreso.objects.select_related("proveedor", "categoria")), pk=pk
            )
            movimientos = selectors.movimientos_factura_egreso(factura)
            obligacion = {
                "documento": factura.numero,
                "tercero_nombre": factura.proveedor.nombre,
                "proyecto_referencia": factura.categoria.nombre,
                "fecha": factura.fecha_emision,
                "vencimiento": factura.fecha_vencimiento,
                "total": factura.total,
                "saldo": factura.saldo,
                "anulado": not factura.activo,
            }
        else:
            costo = get_object_or_404(
                costos.con_saldo(CostoProyecto.objects.select_related("proveedor", "proyecto")), pk=pk
            )
            movimientos = selectors.movimientos_costo(costo)
            obligacion = {
                "documento": costo.numero_documento or costo.descripcion,
                "tercero_nombre": costo.proveedor.nombre,
                "proyecto_referencia": costo.proyecto.referencia if costo.proyecto else "",
                "fecha": costo.fecha,
                "vencimiento": costos.fecha_vencimiento(costo.fecha, costo.proveedor),
                "total": costo.valor,
                "saldo": costo.saldo,
                "anulado": not costo.activo,
                "por_confirmar": costo.por_confirmar,
            }
        datos = {
            "hoy": hoy,
            "lado": lado,
            "obligacion": obligacion,
            "movimientos": selectors.con_saldo_corrido(obligacion["total"], movimientos),
        }
        return Response(montos_a_texto(datos))


# --- Rentabilidad (E7-1, RF-70, RF-71) ---

VER_RENTABILIDAD = ("proyectos.view_proyecto", "costos.view_costoproyecto")


class FiltrosRentabilidad(serializers.Serializer):
    empresa = serializers.CharField(required=False, allow_blank=True)
    anio = serializers.IntegerField(required=False, min_value=2000, max_value=2100)
    mes = serializers.IntegerField(required=False, min_value=1, max_value=12)
    cliente = serializers.IntegerField(required=False, min_value=1)
    estado = serializers.ChoiceField(choices=Proyecto.Estado.choices, required=False)
    q = serializers.CharField(required=False, allow_blank=True)
    orden = serializers.ChoiceField(choices=rentabilidad.ORDENES, required=False, default="margen")


class RentabilidadView(VistaCartera):
    """Cuánto deja cada trabajo (valor antes de IVA − costos de proveedores) y sus sumas por mes, cliente y empresa.

    `?empresa=&anio=&mes=&cliente=&estado=&q=&orden=` (orden: margen, porcentaje, valor, costos, mes).
    Los trabajos cancelados no cuentan."""

    permisos = VER_RENTABILIDAD

    def get(self, request):
        entrada = FiltrosRentabilidad(data={k: v for k, v in request.query_params.items() if v != ""})
        entrada.is_valid(raise_exception=True)
        return Response(montos_a_texto(rentabilidad.rentabilidad(dict(entrada.validated_data))))


class RentabilidadProyectoView(VistaCartera):
    """La rentabilidad de un trabajo, con sus costos por concepto (para su ficha)."""

    permisos = VER_RENTABILIDAD

    def get(self, request, pk):
        proyecto = get_object_or_404(Proyecto, pk=pk)
        return Response(montos_a_texto(rentabilidad.rentabilidad_proyecto(proyecto)))
