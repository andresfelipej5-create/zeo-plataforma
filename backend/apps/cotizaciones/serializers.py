"""Serializadores de cotizaciones. Validan la entrada; los totales SIEMPRE los calcula `services.py`.

Los totales que mande el cliente se ignoran (son de solo lectura).
"""

from decimal import Decimal

from django.core.exceptions import ObjectDoesNotExist
from rest_framework import serializers

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.terceros.models import Cliente, ContactoCliente, Proveedor

from . import services
from .models import Cotizacion, CotizacionItem

DINERO = {"max_digits": 14, "decimal_places": 2}


class CotizacionItemSerializer(serializers.ModelSerializer):
    categoria = serializers.PrimaryKeyRelatedField(queryset=CategoriaConcepto.objects.filter(activo=True))
    proveedor = serializers.PrimaryKeyRelatedField(
        queryset=Proveedor.objects.filter(activo=True), required=False, allow_null=True
    )
    cantidad = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal("0.01"))
    dias = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"), default=Decimal("1"))
    dias_viaje = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"), default=Decimal("0"))
    valor_unitario = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    costo_unitario_estimado = serializers.DecimalField(
        **DINERO, min_value=Decimal("0"), required=False, allow_null=True
    )
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    proveedor_nombre = serializers.CharField(source="proveedor.nombre", read_only=True, default="")

    class Meta:
        model = CotizacionItem
        fields = [
            "id",
            "orden",
            "categoria",
            "categoria_nombre",
            "descripcion",
            "cantidad",
            "dias",
            "dias_viaje",
            "valor_unitario",
            "valor_total",
            "fuente",
            "proveedor",
            "proveedor_nombre",
            "costo_unitario_estimado",
            "notas",
        ]
        read_only_fields = ["id", "orden", "valor_total"]

    def validate_descripcion(self, valor):
        valor = " ".join(valor.split())
        if not valor:
            raise serializers.ValidationError("Describa el ítem.")
        return valor

    def validate(self, datos):
        datos = super().validate(datos)
        fuente = datos.get("fuente", "")
        proveedor = datos.get("proveedor")
        if fuente == CotizacionItem.Fuente.PROVEEDOR and proveedor is None:
            raise serializers.ValidationError({"proveedor": ["Elija el proveedor que presta este ítem."]})
        if fuente != CotizacionItem.Fuente.PROVEEDOR and proveedor is not None:
            raise serializers.ValidationError({"fuente": ["Si el ítem tiene proveedor, la fuente debe ser Proveedor."]})
        return datos


class CotizacionListaSerializer(serializers.ModelSerializer):
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    cliente_nombre = serializers.CharField(source="cliente.nombre", read_only=True)
    estado_nombre = serializers.CharField(source="get_estado_display", read_only=True)

    class Meta:
        model = Cotizacion
        fields = [
            "id",
            "numero",
            "fecha",
            "empresa",
            "empresa_codigo",
            "cliente",
            "cliente_nombre",
            "referencia",
            "trabajo",
            "estado",
            "estado_nombre",
            "total_antes_iva",
            "total",
        ]


class CotizacionSerializer(serializers.ModelSerializer):
    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.filter(activo=True))
    cliente = serializers.PrimaryKeyRelatedField(queryset=Cliente.objects.all())
    contacto = serializers.PrimaryKeyRelatedField(
        queryset=ContactoCliente.objects.all(), required=False, allow_null=True
    )
    items = CotizacionItemSerializer(many=True, required=False)
    cliente_nombre = serializers.CharField(source="cliente.nombre", read_only=True)
    contacto_nombre = serializers.CharField(source="contacto.nombre", read_only=True, default="")
    estado_nombre = serializers.CharField(source="get_estado_display", read_only=True)
    empresa_nombre = serializers.CharField(source="empresa.nombre", read_only=True)
    resumen_costos = serializers.SerializerMethodField()
    documento = serializers.SerializerMethodField()
    proyecto = serializers.SerializerMethodField()
    versiones = serializers.SerializerMethodField()

    class Meta:
        model = Cotizacion
        fields = [
            "id",
            "empresa",
            "empresa_nombre",
            "numero",
            "fecha",
            "cliente",
            "cliente_nombre",
            "contacto",
            "contacto_nombre",
            "referencia",
            "trabajo",
            "territorio",
            "tiempo",
            "medios",
            "concepto_general",
            "estado",
            "estado_nombre",
            "version",
            "version_anterior",
            "versiones",
            "validez_dias",
            "plazo_pago_dias",
            "sumar_retenciones",
            "pct_iva",
            "pct_rte_fte",
            "pct_rte_ica",
            "subtotal",
            "valor_rte_fte",
            "valor_rte_ica",
            "total_antes_iva",
            "valor_iva",
            "total",
            "fecha_aprobacion",
            "condiciones",
            "notas",
            "items",
            "resumen_costos",
            "documento",
            "proyecto",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = [
            "numero",
            "estado",
            "version",
            "version_anterior",
            "pct_iva",
            "pct_rte_fte",
            "pct_rte_ica",
            "subtotal",
            "valor_rte_fte",
            "valor_rte_ica",
            "total_antes_iva",
            "valor_iva",
            "total",
            "fecha_aprobacion",
            "creado_en",
            "actualizado_en",
        ]
        validators = []

    def get_resumen_costos(self, obj):
        """Costo estimado y margen esperado según el lado de costo de los ítems (no se guarda)."""
        totales = services.calcular_totales(
            obj.empresa, obj.fecha, obj.sumar_retenciones, [services.linea_de_item(i) for i in obj.items.all()]
        )
        return {
            "costo_estimado": str(totales.costo_estimado),
            "margen_esperado": str(totales.margen_esperado),
            "items_sin_costo": totales.items_sin_costo,
        }

    def get_versiones(self, obj):
        """Todas las versiones de esta cotización (D-32), de la primera a la última. Vacío si solo hay una."""
        filas = list(
            services.familia(obj)
            .order_by("version", "id")
            .values("id", "numero", "version", "estado", "total_antes_iva", "fecha")
        )
        if len(filas) <= 1:
            return []
        nombres = dict(Cotizacion.Estado.choices)
        return [
            {**f, "estado_nombre": nombres[f["estado"]], "total_antes_iva": str(f["total_antes_iva"])} for f in filas
        ]

    def get_proyecto(self, obj):
        """Id del proyecto creado al aprobar (relación inversa; cotizaciones no importa el módulo proyectos)."""
        try:
            return obj.proyecto.pk
        except ObjectDoesNotExist:
            return None

    def get_documento(self, obj):
        """Datos para el documento que se entrega al cliente (encabezados de empresa, cliente y contacto)."""

        def nit(tercero):
            if not tercero.numero_documento:
                return ""
            dv = f"-{tercero.digito_verificacion}" if tercero.digito_verificacion else ""
            return f"{tercero.numero_documento}{dv}"

        contacto = obj.contacto
        return {
            "empresa_documento": nit(obj.empresa),
            "empresa_persona_natural": obj.empresa.tipo_persona == Empresa.TipoPersona.NATURAL,
            "cliente_razon_social": obj.cliente.razon_social or obj.cliente.nombre,
            "cliente_documento": nit(obj.cliente),
            "contacto_cargo": contacto.cargo if contacto else "",
            "contacto_email": contacto.email if contacto else "",
            "contacto_telefono": contacto.telefono if contacto else "",
        }

    def validate(self, datos):
        datos = super().validate(datos)
        actual = self.instance
        if actual is not None and "empresa" in datos and datos["empresa"] != actual.empresa:
            raise serializers.ValidationError(
                {"empresa": ["La empresa no se puede cambiar. Duplique la cotización en la otra empresa."]}
            )
        cliente = datos.get("cliente", getattr(actual, "cliente", None))
        if "cliente" in datos and not datos["cliente"].activo and (actual is None or actual.cliente != cliente):
            raise serializers.ValidationError({"cliente": ["Ese cliente está desactivado."]})
        contacto = datos.get("contacto", getattr(actual, "contacto", None))
        if contacto is not None and contacto.cliente_id != getattr(cliente, "id", None):
            raise serializers.ValidationError({"contacto": ["Ese contacto no pertenece al cliente elegido."]})
        return datos

    def _guardar(self, datos, **extra):
        items = datos.pop("items", None)
        if items is None:
            items = (
                []
                if self.instance is None
                else [{c: getattr(i, c) for c in services.CAMPOS_ITEM} for i in self.instance.items.all()]
            )
        usuario = self.context["request"].user
        try:
            return services.guardar_cotizacion(datos=datos, items=items, usuario=usuario, **extra)
        except services.ErrorCotizacion as error:
            raise serializers.ValidationError({"detail": str(error)}) from error

    def create(self, datos):
        empresa = datos.pop("empresa")
        datos.setdefault("condiciones", services.CONDICIONES_POR_DEFECTO)
        return self._guardar(datos, empresa=empresa)

    def update(self, instancia, datos):
        datos.pop("empresa", None)
        return self._guardar(datos, cotizacion=instancia)


# --- Vista previa de totales (sin guardar) -----------------------------------------------------------------------


class LineaPreviaSerializer(serializers.Serializer):
    """Fila del editor para la vista previa. Una fila a medio llenar (sin valor) simplemente suma 0."""

    cantidad = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal("0"))
    dias = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"), default=Decimal("1"))
    dias_viaje = serializers.DecimalField(max_digits=6, decimal_places=2, min_value=Decimal("0"), default=Decimal("0"))
    valor_unitario = serializers.DecimalField(**DINERO, min_value=Decimal("0"))
    costo_unitario_estimado = serializers.DecimalField(
        **DINERO, min_value=Decimal("0"), required=False, allow_null=True
    )
    fuente = serializers.ChoiceField(choices=CotizacionItem.Fuente.choices, required=False, allow_blank=True)


class AprobarSerializer(serializers.Serializer):
    """Datos opcionales al aprobar: cuándo se hace el trabajo (pasan al proyecto que se crea)."""

    fecha_inicio = serializers.DateField(required=False, allow_null=True)
    fecha_fin = serializers.DateField(required=False, allow_null=True)

    def validate(self, datos):
        inicio, fin = datos.get("fecha_inicio"), datos.get("fecha_fin")
        if inicio and fin and fin < inicio:
            raise serializers.ValidationError({"fecha_fin": ["La fecha final no puede ser antes de la inicial."]})
        if fin and not inicio:
            raise serializers.ValidationError({"fecha_inicio": ["Indique también la fecha de inicio."]})
        return datos


class NumeroSugeridoSerializer(serializers.Serializer):
    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.filter(activo=True))
    fecha = serializers.DateField()


class VistaPreviaSerializer(serializers.Serializer):
    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.filter(activo=True))
    fecha = serializers.DateField()
    sumar_retenciones = serializers.BooleanField(default=False)
    items = LineaPreviaSerializer(many=True)
