"""API de facturación (E5-1, E5-2): registrar y consultar documentos de cobro. Saldo y pagos están en recaudos."""

import datetime

from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.catalogos.services import ParametroNoEncontrado
from apps.core import dian
from apps.core.filters import FiltroEmpresaMixin
from apps.core.formato import montos_a_texto
from apps.core.permissions import PermisosDeModelo

from . import services
from .filters import DocumentoFilter
from .models import DocumentoCobro
from .serializers import (
    ArchivoDianSerializer,
    ArchivosDianSerializer,
    CalcularDocumentoSerializer,
    DocumentoSerializer,
    RegistrarDocumentoSerializer,
    RegistrarLoteDianSerializer,
)

MENSAJE_PESO_LOTE = "Los archivos pesan más de 50 MB en total. Cárguelos en varias veces."


def _error(mensaje: str) -> Response:
    return Response({"detail": mensaje}, status=status.HTTP_400_BAD_REQUEST)


def _leer_archivos(subidos) -> list[tuple[str, bytes]] | None:
    """Lee los archivos subidos en memoria; `None` si en total pasan del límite del lote (se mira antes de leer)."""
    if sum(a.size for a in subidos) > dian.MAX_LOTE:
        return None
    return [(a.name or "", a.read()) for a in subidos]


class DocumentoViewSet(FiltroEmpresaMixin, mixins.CreateModelMixin, viewsets.ReadOnlyModelViewSet):
    """Facturas (ZËO) y cuentas de cobro (JB). Se registran con POST; no se editan (si hubo un error se anulan en
    `/cuentas-por-cobrar/{id}/anular/`, que sabe si ya hay pagos). `calcular/` da la vista previa de IVA y total."""

    queryset = DocumentoCobro.objects.select_related(
        "empresa", "proyecto__cliente", "reemplazado_por"
    ).prefetch_related("reparto__proyecto")
    serializer_class = DocumentoSerializer
    permission_classes = [PermisosDeModelo]
    filterset_class = DocumentoFilter
    ordering_fields = ["fecha_emision", "fecha_vencimiento", "total", "numero"]
    ordering = ["-fecha_emision", "-id"]

    def create(self, request, *args, **kwargs):
        entrada = RegistrarDocumentoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        try:
            documento = services.registrar_documento(usuario=request.user, **entrada.validated_data)
        except services.NumeroRepetido as error:
            # La pantalla pregunta y reenvía con `confirmar_numero_repetido: true` (B-2).
            return Response({"detail": str(error), "codigo": error.codigo}, status=status.HTTP_400_BAD_REQUEST)
        except (services.ErrorFacturacion, ParametroNoEncontrado) as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(DocumentoSerializer(documento).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="leer-dian", parser_classes=[MultiPartParser])
    def leer_dian(self, request):
        """Lee una factura electrónica (.zip de la DIAN o .xml suelto, E5-3) y devuelve sus datos y los de la
        plataforma. No guarda nada: la persona revisa, elige el trabajo y registra con el POST normal (con `cufe`,
        `iva_dian` y `total_dian`)."""
        entrada = ArchivoDianSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        archivo = entrada.validated_data["archivo"]
        if archivo.size > dian.MAX_ZIP:
            return _error("El archivo pesa más de 10 MB: no parece una factura.")
        try:
            resultado = services.revisar_factura_dian(archivo.read(), archivo.name or "")
        except dian.ErrorArchivoDian as error:
            return _error(str(error))
        return Response(montos_a_texto(resultado))

    @action(detail=False, methods=["post"], url_path="leer-dian-lote", parser_classes=[MultiPartParser])
    def leer_dian_lote(self, request):
        """Carga de facturas (T-55): uno o varios archivos (.xml, .zip de la DIAN o .zip con muchas). Revisa cada
        factura. No guarda nada."""
        entrada = ArchivosDianSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        archivos = _leer_archivos(entrada.validated_data["archivo"])
        if archivos is None:
            return _error(MENSAJE_PESO_LOTE)
        try:
            resultado = services.revisar_lote_dian(archivos)
        except dian.ErrorArchivoDian as error:
            return _error(str(error))
        return Response(montos_a_texto(resultado))

    @action(detail=False, methods=["post"], url_path="registrar-dian-lote", parser_classes=[MultiPartParser])
    def registrar_dian_lote(self, request):
        """Carga de facturas (T-55): registra las elegidas. Los archivos se vuelven a leer y revisar."""
        entrada = RegistrarLoteDianSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        archivos = _leer_archivos(entrada.validated_data["archivo"])
        if archivos is None:
            return _error(MENSAJE_PESO_LOTE)
        try:
            resultados = services.registrar_lote_dian(archivos, entrada.validated_data["elecciones"], request.user)
        except dian.ErrorArchivoDian as error:
            return _error(str(error))
        return Response({"resultados": montos_a_texto(resultados)})

    @action(detail=False, methods=["post"])
    def calcular(self, request):
        """Vista previa (no guarda): tipo, IVA, total, vencimiento y retenciones esperadas."""
        entrada = CalcularDocumentoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        d = entrada.validated_data
        proyecto, subtotal, fecha = d["proyecto"], d["subtotal"], d["fecha_emision"]
        plazo = d.get("dias_pago")
        plazo = plazo if plazo is not None else services.plazo_de_pago(proyecto.cliente)
        try:
            iva = services.calcular_iva(proyecto.empresa, subtotal, fecha)
            fte, ica = services.retenciones_esperadas(proyecto.empresa, subtotal, fecha)
        except ParametroNoEncontrado as error:
            return Response({"detail": str(error)}, status=status.HTTP_400_BAD_REQUEST)
        tipo = services.tipo_de_documento(proyecto.empresa)
        return Response(
            {
                "tipo": tipo,
                "tipo_nombre": DocumentoCobro.Tipo(tipo).label,
                "valor_iva": str(iva),
                "total": str(subtotal + iva),
                "dias_pago": plazo,
                "plazo_por_defecto": proyecto.cliente.dias_pago is None and d.get("dias_pago") is None,
                "fecha_vencimiento": fecha + datetime.timedelta(days=plazo),
                "rte_fte_esperada": str(fte),
                "rte_ica_esperada": str(ica),
            }
        )
