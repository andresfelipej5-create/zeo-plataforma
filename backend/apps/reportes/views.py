"""API de cartera (E6-5): un solo lugar para ver lo que le deben a la empresa y lo que la empresa debe (T-40).

Solo lectura. Todos los endpoints aceptan los mismos filtros (se combinan):
`?empresa=&desde=&hasta=&proyecto=&cliente=&proveedor=&estado=&rango=&q=&orden=`
(`desde`/`hasta`: fecha del documento o del costo; `estado`: VENCIDO, POR_VENCER, AL_DIA, SIN_FECHA, PAGADO;
`rango`: AL_DIA, 1_30, 31_60, 61_90, MAS_90; `orden`: valor, antiguedad, vencimiento).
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
from apps.facturacion.models import DocumentoCobro
from apps.recaudos.selectors import con_saldo as documentos_con_saldo

from . import selectors

VER_COBRAR = ("facturacion.view_documentocobro", "recaudos.view_recaudo")
VER_PAGAR = ("costos.view_costoproyecto", "costos.view_pagoproveedor")
TOP = 10


class PuedeVer(BasePermission):
    """Exige los permisos de lectura de los módulos que la vista reúne (`permisos` en la vista)."""

    message = "No tiene permiso para ver esta información."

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
        pagar = selectors.por_pagar({**f, "tercero": f.get("proveedor")}, hoy)
        datos = {
            "hoy": hoy,
            "dias_por_vencer": DIAS_POR_VENCER,
            "cobrar": _lado(cobrar, f["orden"]),
            "pagar": _lado(pagar, f["orden"]),
            "flujo": selectors.flujo_mensual(f, hoy),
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
            items = selectors.por_pagar({**f, "tercero": f.get("proveedor")}, hoy)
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
    """Historial de pagos de un documento (`?lado=COBRAR&id=`) o de un costo (`?lado=PAGAR&id=`), con saldo corrido."""

    @property
    def permisos(self):
        return VER_PAGAR if self.request.query_params.get("lado") == selectors.PAGAR else VER_COBRAR

    def get(self, request):
        lado = request.query_params.get("lado")
        pk = request.query_params.get("id", "")
        if lado not in (selectors.COBRAR, selectors.PAGAR) or not pk.isdigit():
            raise serializers.ValidationError({"detail": "Indique `lado` (COBRAR o PAGAR) e `id`."})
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
