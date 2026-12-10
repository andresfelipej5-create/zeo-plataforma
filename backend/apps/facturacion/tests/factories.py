"""Datos INVENTADOS para pruebas de facturación (CLAUDE.md §6)."""

import datetime
from decimal import Decimal

from apps.core.models import Empresa
from apps.facturacion import services
from apps.proyectos.tests.factories import ProyectoFactory

_contador = iter(range(1, 100000))


def documento(
    proyecto=None,
    *,
    empresa="ZEO",
    subtotal="1000000",
    fecha=datetime.date(2026, 9, 1),
    dias_pago=30,
    numero=None,
    cliente=None,
):
    """Registra un documento con el servicio real (IVA y retenciones calculados por el sistema)."""
    if proyecto is None:
        extra = {"cliente": cliente} if cliente else {}
        proyecto = ProyectoFactory(empresa=Empresa.objects.get(codigo=empresa), **extra)
    return services.registrar_documento(
        proyecto=proyecto,
        numero=numero or str(next(_contador)),
        fecha_emision=fecha,
        subtotal=Decimal(subtotal),
        dias_pago=dias_pago,
        usuario=None,
    )
