"""Validación de entradas del control tributario (los montos llegan como texto decimal y nunca como float)."""

import datetime

from rest_framework import serializers

from .analisis import AGRUPACIONES, ESCENARIOS
from .models import (
    AsignacionIvaRecaudo,
    Impuesto,
    MovimientoReserva,
    PerfilTributario,
    Periodicidad,
    ReservaTributaria,
    RevisionIvaCompra,
    VerificacionRetencion,
)

DINERO = {"max_digits": 14, "decimal_places": 2}


class Rango(serializers.Serializer):
    desde = serializers.DateField(required=False)
    hasta = serializers.DateField(required=False)

    def validate(self, datos):
        hoy = datetime.date.today()
        datos.setdefault("desde", hoy.replace(day=1))
        datos.setdefault("hasta", hoy)
        if datos["desde"] > datos["hasta"]:
            raise serializers.ValidationError({"desde": "La fecha inicial debe ser anterior a la final."})
        if (datos["hasta"] - datos["desde"]).days > 366 * 5:
            raise serializers.ValidationError({"desde": "Elige un rango de máximo cinco años."})
        return datos


class Fecha(serializers.Serializer):
    fecha = serializers.DateField(required=False, default=datetime.date.today)


class Historico(Rango):
    agrupacion = serializers.ChoiceField(choices=list(AGRUPACIONES), default="mes")


class PerfilEntrada(serializers.ModelSerializer):
    numero_documento = serializers.RegexField(
        r"^\d{5,15}$",
        required=False,
        allow_blank=True,
        error_messages={"invalid": "Escribe el NIT solo con números, sin DV."},
    )
    digito_verificacion = serializers.RegexField(r"^\d?$", required=False, allow_blank=True)
    responsabilidades_rut = serializers.ListField(child=serializers.RegexField(r"^\d{1,2}$"), required=False)
    campos_por_validar = serializers.ListField(child=serializers.CharField(max_length=40), required=False)

    class Meta:
        model = PerfilTributario
        fields = [
            "regimen", "gran_contribuyente", "periodicidad_iva", "agente_retenedor", "autorretenedor",
            "responsable_ica", "municipio_ica", "actividad_economica", "periodicidad_ica", "agente_reteica",
            "responsable_inc", "responsabilidades_rut", "fecha_rut", "campos_por_validar", "notas",
            "numero_documento", "digito_verificacion",
        ]  # fmt: skip
        extra_kwargs = {"actividad_economica": {"validators": []}}

    def validate_actividad_economica(self, valor):
        if valor and not valor.isdigit():
            raise serializers.ValidationError("El código CIIU son números, p. ej. 7420.")
        return valor


class TarifaIca(serializers.Serializer):
    tarifa_por_mil = serializers.DecimalField(max_digits=8, decimal_places=3)
    vigente_desde = serializers.DateField()
    fuente = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class Generar(serializers.Serializer):
    anio = serializers.IntegerField(min_value=2020, max_value=2100)


class ObligacionManual(serializers.Serializer):
    impuesto = serializers.ChoiceField(choices=[c for c in Impuesto.choices if c[0] != "GENERAL"])
    periodicidad = serializers.ChoiceField(choices=Periodicidad.choices)
    periodo_inicio = serializers.DateField()
    periodo_fin = serializers.DateField()
    cuota = serializers.IntegerField(min_value=1, max_value=12, required=False, default=1)
    nombre = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    fecha_vencimiento = serializers.DateField(required=False, allow_null=True)
    valor_declarado = serializers.DecimalField(**DINERO, required=False, allow_null=True, min_value=0)
    notas = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, datos):
        if datos["periodo_fin"] < datos["periodo_inicio"]:
            raise serializers.ValidationError({"periodo_fin": "El periodo termina antes de empezar."})
        return datos


class ObligacionCambio(serializers.Serializer):
    fecha_vencimiento = serializers.DateField(required=False, allow_null=True)
    ajuste = serializers.DecimalField(**DINERO, required=False)
    nota_ajuste = serializers.CharField(max_length=200, required=False, allow_blank=True)
    notas = serializers.CharField(required=False, allow_blank=True)


class Pago(serializers.Serializer):
    valor = serializers.DecimalField(**DINERO, min_value=0)
    fecha = serializers.DateField()
    referencia = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    reserva = serializers.IntegerField(required=False, allow_null=True)
    egreso = serializers.IntegerField(required=False, allow_null=True)


class Declarar(serializers.Serializer):
    valor_declarado = serializers.DecimalField(**DINERO, min_value=0)
    fecha_presentacion = serializers.DateField()
    numero_formulario = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    pago = Pago(required=False, allow_null=True)


class ReservaNueva(serializers.Serializer):
    tipo = serializers.ChoiceField(choices=ReservaTributaria.Tipo.choices)
    nombre = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    cuenta = serializers.IntegerField(required=False, allow_null=True)
    notas = serializers.CharField(required=False, allow_blank=True, default="")


class Movimiento(serializers.Serializer):
    tipo = serializers.ChoiceField(
        choices=[c for c in MovimientoReserva.Tipo.choices if c[0] != MovimientoReserva.Tipo.PAGO_IMPUESTO]
    )
    fecha = serializers.DateField()
    valor = serializers.DecimalField(**DINERO, min_value=0)
    descripcion = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    referencia = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")


class Anulacion(serializers.Serializer):
    motivo = serializers.CharField(max_length=200)


class RevisionCompra(serializers.Serializer):
    estado = serializers.ChoiceField(choices=RevisionIvaCompra.Estado.choices)
    motivo = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    periodo_descuento = serializers.DateField(required=False, allow_null=True)


class Verificacion(serializers.Serializer):
    estado = serializers.ChoiceField(choices=VerificacionRetencion.Estado.choices)
    retencion_iva = serializers.DecimalField(**DINERO, min_value=0, required=False, default=0)
    soporte = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    notas = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class Reparto(serializers.Serializer):
    modo = serializers.ChoiceField(choices=AsignacionIvaRecaudo.Modo.choices)


class Simulacion(serializers.Serializer):
    meses_base = serializers.ChoiceField(choices=[3, 6, 12], default=6)
    horizonte = serializers.ChoiceField(choices=[3, 6, 12], default=6)
    escenario = serializers.ChoiceField(choices=[*ESCENARIOS, "personalizado"], default="moderado")
    crecimiento = serializers.DecimalField(max_digits=6, decimal_places=2, required=False, min_value=-90,
                                           max_value=500)  # fmt: skip
    ventas_mensuales = serializers.DecimalField(**DINERO, required=False, allow_null=True, min_value=0)

    def validate(self, datos):
        if datos["escenario"] == "personalizado" and datos.get("crecimiento") is None:
            raise serializers.ValidationError({"crecimiento": "Escribe cuánto crees que cambian tus ventas (%)."})
        if datos["escenario"] != "personalizado":
            datos["crecimiento"] = ESCENARIOS[datos["escenario"]]
        return datos


class AlertaRevisar(serializers.Serializer):
    clave = serializers.CharField(max_length=160)
