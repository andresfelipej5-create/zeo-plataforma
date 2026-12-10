"""Datos INVENTADOS para pruebas. Nunca usar datos reales de clientes ni de Proveedores.xlsx (SECURITY.md §2.2)."""

import factory

from apps.terceros.models import Cliente, ContactoCliente, Proveedor


class ClienteFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Cliente

    nombre = factory.Sequence(lambda n: f"CLIENTE PRUEBA {n}")
    dias_pago = 60


class ContactoClienteFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ContactoCliente

    cliente = factory.SubFactory(ClienteFactory)
    nombre = factory.Sequence(lambda n: f"Contacto Prueba {n}")


class ProveedorFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Proveedor

    nombre = factory.Sequence(lambda n: f"PROVEEDOR PRUEBA {n}")
    condicion_pago = Proveedor.CondicionPago.MENSUAL
