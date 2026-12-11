"""Serializadores de proyectos. Validan la entrada; las reglas están en services.py."""

from decimal import Decimal

from rest_framework import serializers

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.terceros.models import Cliente

from . import services
from .models import Programacion, Proyecto, ProyectoDesglose

DINERO = {"max_digits": 14, "decimal_places": 2}


class DesgloseSerializer(serializers.ModelSerializer):
    categoria = serializers.PrimaryKeyRelatedField(queryset=CategoriaConcepto.objects.filter(activo=True))
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    valor = serializers.DecimalField(**DINERO, min_value=Decimal("0"))

    class Meta:
        model = ProyectoDesglose
        fields = ["categoria", "categoria_nombre", "valor"]


class ProgramacionSerializer(serializers.ModelSerializer):
    """Día agendado. Incluye datos del proyecto para pintarlo en el calendario sin otra consulta."""

    proyecto_cliente = serializers.CharField(source="proyecto.cliente.nombre", read_only=True)
    proyecto_referencia = serializers.CharField(source="proyecto.referencia", read_only=True)
    proyecto_descripcion = serializers.CharField(source="proyecto.descripcion", read_only=True)
    empresa_codigo = serializers.CharField(source="proyecto.empresa.codigo", read_only=True)
    # Para pintar cada trabajo con el color de su estado en el calendario (T-62).
    proyecto_estado = serializers.CharField(source="proyecto.estado", read_only=True)
    proyecto_estado_nombre = serializers.CharField(source="proyecto.get_estado_display", read_only=True)

    class Meta:
        model = Programacion
        fields = [
            "id",
            "proyecto",
            "proyecto_cliente",
            "proyecto_referencia",
            "proyecto_descripcion",
            "proyecto_estado",
            "proyecto_estado_nombre",
            "empresa_codigo",
            "fecha",
            "hora_inicio",
            "hora_fin",
            "descripcion",
            "lugar",
            "notas",
            "activo",
        ]

    def validate(self, datos):
        datos = super().validate(datos)
        if self.instance is not None and "proyecto" in datos and datos["proyecto"] != self.instance.proyecto:
            raise serializers.ValidationError({"proyecto": ["Un día agendado no cambia de proyecto."]})
        proyecto = datos.get("proyecto", getattr(self.instance, "proyecto", None))
        fecha = datos.get("fecha", getattr(self.instance, "fecha", None))
        activo = datos.get("activo", getattr(self.instance, "activo", True))
        if proyecto is not None and fecha is not None and activo:
            repetido = Programacion.objects.filter(proyecto=proyecto, fecha=fecha, activo=True)
            if self.instance is not None:
                repetido = repetido.exclude(pk=self.instance.pk)
            if repetido.exists():
                raise serializers.ValidationError({"fecha": ["Este trabajo ya está agendado ese día."]})
        inicio = datos.get("hora_inicio", getattr(self.instance, "hora_inicio", None))
        fin = datos.get("hora_fin", getattr(self.instance, "hora_fin", None))
        if inicio and fin and fin <= inicio:
            raise serializers.ValidationError({"hora_fin": ["La hora final debe ser después de la inicial."]})
        return datos


class AgendarRangoSerializer(serializers.Serializer):
    desde = serializers.DateField()
    hasta = serializers.DateField()
    descripcion = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    lugar = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    hora_inicio = serializers.TimeField(required=False, allow_null=True)
    hora_fin = serializers.TimeField(required=False, allow_null=True)

    def validate(self, datos):
        if datos["hasta"] < datos["desde"]:
            raise serializers.ValidationError({"hasta": ["El último día no puede ser antes del primero."]})
        inicio, fin = datos.get("hora_inicio"), datos.get("hora_fin")
        if inicio and fin and fin <= inicio:
            raise serializers.ValidationError({"hora_fin": ["La hora final debe ser después de la inicial."]})
        return datos


class ProyectoListaSerializer(serializers.ModelSerializer):
    empresa_codigo = serializers.CharField(source="empresa.codigo", read_only=True)
    cliente_nombre = serializers.CharField(source="cliente.nombre", read_only=True)
    estado_nombre = serializers.CharField(source="get_estado_display", read_only=True)
    cotizacion_numero = serializers.CharField(source="cotizacion.numero", read_only=True, default="")

    class Meta:
        model = Proyecto
        fields = [
            "id",
            "empresa_codigo",
            "cliente",
            "cliente_nombre",
            "referencia",
            "descripcion",
            "estado",
            "estado_nombre",
            "fecha_inicio",
            "fecha_fin",
            "anio",
            "mes",
            "valor_neto",
            "cotizacion",
            "cotizacion_numero",
        ]


class ProyectoSerializer(serializers.ModelSerializer):
    empresa = serializers.SlugRelatedField(slug_field="codigo", queryset=Empresa.objects.filter(activo=True))
    empresa_nombre = serializers.CharField(source="empresa.nombre", read_only=True)
    cliente = serializers.PrimaryKeyRelatedField(queryset=Cliente.objects.all())
    cliente_nombre = serializers.CharField(source="cliente.nombre", read_only=True)
    estado_nombre = serializers.CharField(source="get_estado_display", read_only=True)
    cotizacion_numero = serializers.CharField(source="cotizacion.numero", read_only=True, default="")
    valor_neto = serializers.DecimalField(**DINERO, min_value=Decimal("0"), required=False)
    anio = serializers.IntegerField(min_value=2000, max_value=2100, required=False)
    mes = serializers.IntegerField(min_value=1, max_value=12, required=False)
    desglose = DesgloseSerializer(many=True, required=False)
    programacion = serializers.SerializerMethodField()
    # Solo al escribir: agenda estos días junto con el proyecto (crear un trabajo desde el calendario).
    agendar = AgendarRangoSerializer(write_only=True, required=False)

    class Meta:
        model = Proyecto
        fields = [
            "id",
            "empresa",
            "empresa_nombre",
            "cliente",
            "cliente_nombre",
            "cotizacion",
            "cotizacion_numero",
            "referencia",
            "descripcion",
            "estado",
            "estado_nombre",
            "fecha_inicio",
            "fecha_fin",
            "anio",
            "mes",
            "valor_neto",
            "desglose",
            "programacion",
            "agendar",
            "notas",
            "creado_en",
            "actualizado_en",
        ]
        # Estado: solo con las acciones iniciar/realizar/cancelar/reabrir (E3-4, D-20).
        # Cotización: la asigna la aprobación.
        read_only_fields = ["cotizacion", "estado", "creado_en", "actualizado_en"]

    def get_programacion(self, obj):
        dias = [p for p in obj.programacion.all() if p.activo]
        return ProgramacionSerializer(dias, many=True).data

    def validate(self, datos):
        datos = super().validate(datos)
        actual = self.instance
        if actual is not None and "empresa" in datos and datos["empresa"] != actual.empresa:
            raise serializers.ValidationError({"empresa": ["La empresa de un proyecto no se cambia."]})
        if actual is not None and actual.cotizacion_id and "cliente" in datos and datos["cliente"] != actual.cliente:
            raise serializers.ValidationError({"cliente": ["El cliente viene de la cotización aprobada."]})
        cliente = datos.get("cliente")
        if cliente is not None and not cliente.activo and (actual is None or actual.cliente != cliente):
            raise serializers.ValidationError({"cliente": ["Ese cliente está desactivado."]})
        categorias = [d["categoria"].pk for d in datos.get("desglose", [])]
        if len(categorias) != len(set(categorias)):
            raise serializers.ValidationError({"desglose": ["Cada concepto va una sola vez en el desglose."]})
        return datos

    def _guardar(self, datos, **extra):
        desglose = datos.pop("desglose", None)
        agendar = datos.pop("agendar", None)
        try:
            return services.guardar_proyecto(
                datos=datos, desglose=desglose, agendar=agendar, usuario=self.context["request"].user, **extra
            )
        except services.ErrorProyecto as error:
            raise serializers.ValidationError({"detail": str(error)}) from error

    def create(self, datos):
        return self._guardar(datos, empresa=datos.pop("empresa"))

    def update(self, instancia, datos):
        datos.pop("empresa", None)
        return self._guardar(datos, proyecto=instancia)
