"""Las reglas críticas también las protege la base de datos, no solo el código."""

import datetime
from decimal import Decimal

import pytest
from django.db import IntegrityError

from apps.core.models import Empresa
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.models import Proyecto
from apps.terceros.models import Cliente

pytestmark = pytest.mark.django_db


@pytest.fixture
def proyecto():
    cliente = Cliente.objects.create(nombre="CLIENTE PRUEBA")
    return Proyecto.objects.create(
        empresa=Empresa.objects.get(codigo="ZEO"), cliente=cliente, anio=2026, mes=3, valor_neto=Decimal("1000")
    )


def test_cliente_nombre_unico_sin_importar_mayusculas():
    Cliente.objects.create(nombre="Fusion")
    with pytest.raises(IntegrityError):
        Cliente.objects.create(nombre="FUSION")


def test_documento_total_debe_cuadrar(proyecto):
    with pytest.raises(IntegrityError):
        DocumentoCobro.objects.create(
            empresa=proyecto.empresa,
            proyecto=proyecto,
            tipo="FACTURA",
            numero="ZEO1",
            fecha_emision=datetime.date(2026, 3, 1),
            dias_pago=60,
            fecha_vencimiento=datetime.date(2026, 4, 30),
            subtotal=Decimal("1000"),
            valor_iva=Decimal("190"),
            total=Decimal("1000"),
        )


def test_mes_de_proyecto_valido():
    with pytest.raises(IntegrityError):
        Proyecto.objects.create(
            empresa=Empresa.objects.get(codigo="JB"), cliente=Cliente.objects.create(nombre="X"), anio=2026, mes=13
        )
