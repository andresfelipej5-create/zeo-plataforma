"""Datos inventados para pruebas de proyectos (nunca datos reales, CLAUDE.md §6)."""

import factory

from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.terceros.tests.factories import ClienteFactory


class ProyectoFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Proyecto

    empresa = factory.LazyFunction(lambda: Empresa.objects.get(codigo="ZEO"))
    cliente = factory.SubFactory(ClienteFactory)
    referencia = factory.Sequence(lambda n: f"MARCA {n}")
    descripcion = "Fotos en estudio"
    anio = 2026
    mes = 9
    valor_neto = 1000000
