"""Datos INVENTADOS para pruebas de costos (nunca datos reales ni de Proveedores.xlsx, CLAUDE.md §6)."""

import datetime

import factory

from apps.catalogos.models import CategoriaConcepto
from apps.costos.models import CostoProyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.tests.factories import ProveedorFactory


class CostoFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CostoProyecto

    proyecto = factory.SubFactory(ProyectoFactory)
    empresa = factory.LazyAttribute(lambda o: o.proyecto.empresa)
    proveedor = factory.SubFactory(ProveedorFactory)
    categoria = factory.LazyFunction(lambda: CategoriaConcepto.objects.get(codigo="ASIST"))
    descripcion = factory.Sequence(lambda n: f"Asistente {n}")
    valor = 500000
    fecha = datetime.date(2026, 9, 1)
