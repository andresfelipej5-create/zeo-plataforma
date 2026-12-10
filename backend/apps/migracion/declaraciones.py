"""Retenciones declaradas en el formulario 350 (D-39, control C-16). Las registra un administrador con lo que entrega
la contadora (P-82); un valor nuevo para el mismo mes y concepto reemplaza al anterior y queda quién lo cambió."""

import datetime
from decimal import Decimal, InvalidOperation

from django.db import transaction

from apps.core.models import Empresa

from .carga import PERMISO
from .models import DeclaracionRetencion


class ErrorDeclaracion(Exception):
    pass


@transaction.atomic
def registrar_declaracion(
    *, periodo: str, valor, fuente: str, usuario, concepto: str = "SERVICIOS", empresa: str = "ZEO"
) -> DeclaracionRetencion:
    if usuario is None or not usuario.has_perm(PERMISO):
        raise ErrorDeclaracion("Solo un administrador registra lo declarado en el formulario 350.")
    try:
        anio, mes = (int(x) for x in periodo.split("-"))
        inicio = datetime.date(anio, mes, 1)
    except ValueError:
        raise ErrorDeclaracion("El periodo debe ser AAAA-MM (p. ej. 2026-03).") from None
    try:
        monto = Decimal(str(valor))
    except InvalidOperation:
        raise ErrorDeclaracion("El valor debe ser un número en pesos (p. ej. 125000 o 125000.50).") from None
    if monto < 0 or monto != monto.quantize(Decimal("0.01")):
        raise ErrorDeclaracion("El valor debe ser positivo y con máximo dos decimales.")
    if concepto not in DeclaracionRetencion.Concepto.values:
        raise ErrorDeclaracion(f"Concepto desconocido: {concepto}.")
    if not fuente.strip():
        raise ErrorDeclaracion("Diga de dónde sale el valor (número del formulario 350, correo de la contadora…).")
    try:
        la_empresa = Empresa.objects.get(codigo=empresa)
    except Empresa.DoesNotExist:
        raise ErrorDeclaracion(f"No existe la empresa {empresa}.") from None
    declaracion, _ = DeclaracionRetencion.objects.update_or_create(
        empresa=la_empresa,
        periodo=inicio,
        concepto=concepto,
        defaults={"valor": monto, "fuente": fuente.strip(), "actualizado_por": usuario},
        create_defaults={
            "valor": monto,
            "fuente": fuente.strip(),
            "creado_por": usuario,
            "actualizado_por": usuario,
        },
    )
    return declaracion
