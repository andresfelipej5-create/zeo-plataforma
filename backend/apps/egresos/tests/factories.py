"""Datos INVENTADOS para pruebas de egresos (nunca datos reales ni de data/, CLAUDE.md §6)."""

import datetime

import factory

from apps.core.models import Empresa
from apps.egresos.models import CategoriaEgreso, Egreso, GastoFijo, GastoFijoMes


class GastoFijoFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = GastoFijo

    empresa = factory.LazyFunction(lambda: Empresa.objects.get(codigo="ZEO"))
    categoria = factory.LazyFunction(lambda: CategoriaEgreso.objects.get(codigo="SERVICIOS"))
    concepto = factory.Sequence(lambda n: f"Servicio fijo {n}")
    valor = 200000
    dia_pago = 10


class GastoFijoMesFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = GastoFijoMes

    gasto_fijo = factory.SubFactory(GastoFijoFactory)
    periodo = datetime.date(2026, 10, 1)
    valor_planeado = factory.LazyAttribute(lambda o: o.gasto_fijo.valor)


class EgresoFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Egreso

    empresa = factory.LazyFunction(lambda: Empresa.objects.get(codigo="ZEO"))
    fecha = datetime.date(2026, 10, 5)
    categoria = factory.LazyFunction(lambda: CategoriaEgreso.objects.get(codigo="SERVICIOS"))
    concepto = factory.Sequence(lambda n: f"Pago de prueba {n}")
    valor = 100000
    beneficiario = "Empresa de servicios de prueba"
