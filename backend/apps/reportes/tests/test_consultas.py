"""Rendimiento: las listas de la API no repiten consultas por cada fila (sin N+1).

Cada endpoint se llama con pocos y con más registros; el número de consultas a la base debe ser el mismo. Si una
lista empieza a crecer con los datos, esta prueba lo detecta antes de que la plataforma se vuelva lenta.
Todos los datos son INVENTADOS (CLAUDE.md §6).
"""

import datetime
from decimal import Decimal

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.catalogos.models import CategoriaConcepto, CuentaBancaria
from apps.core.models import Empresa
from apps.costos import services as costos
from apps.costos.tests.factories import CostoFactory
from apps.egresos import services as egresos
from apps.egresos.models import CategoriaEgreso, FacturaEgreso
from apps.facturacion.tests.factories import documento
from apps.proyectos.models import Programacion
from apps.proyectos.tests.factories import ProyectoFactory
from apps.recaudos import services as recaudos
from apps.terceros.tests.factories import ClienteFactory, ContactoClienteFactory, ProveedorFactory

pytestmark = pytest.mark.django_db

FECHA = datetime.date(2026, 10, 5)
D = Decimal

ENDPOINTS = [
    "/api/v1/clientes/",
    "/api/v1/contactos/",
    "/api/v1/proveedores/",
    "/api/v1/cotizaciones/",
    "/api/v1/proyectos/",
    "/api/v1/programacion/?desde=2026-10-01&hasta=2026-10-31",
    "/api/v1/programacion/agenda/",
    "/api/v1/proyectos/resumen/",
    "/api/v1/cotizaciones/resumen/",
    "/api/v1/egresos/resumen/",
    "/api/v1/costos/",
    "/api/v1/costos/por-pagar/",
    "/api/v1/pagos-proveedor/",
    "/api/v1/documentos-cobro/",
    "/api/v1/cuentas-por-cobrar/",
    "/api/v1/recaudos/",
    "/api/v1/egresos/",
    "/api/v1/facturas-egreso/",
    "/api/v1/gastos-fijos/",
    "/api/v1/cartera/resumen/",
    "/api/v1/cartera/por-cobrar/",
    "/api/v1/cartera/por-pagar/",
    "/api/v1/rentabilidad/",
]


def _unidad(n: int, usuario) -> None:
    """Un cliente con su trabajo, día agendado, costo pagado, factura cobrada y un egreso con factura de proveedor."""
    zeo = Empresa.objects.get(codigo="ZEO")
    cliente = ClienteFactory(nombre=f"CLIENTE PRUEBA {n}")
    ContactoClienteFactory(cliente=cliente)
    proyecto = ProyectoFactory(empresa=zeo, cliente=cliente)
    Programacion.objects.create(proyecto=proyecto, fecha=datetime.date(2026, 10, 1 + n))
    costo = CostoFactory(proyecto=proyecto)
    costos.registrar_pago_proveedor(
        proveedor=costo.proveedor,
        fecha=FECHA,
        aplicaciones=[{"costo": costo, "valor": D("100000")}],
        usuario=None,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
    )
    doc = documento(proyecto, fecha=FECHA)
    recaudos.registrar_recaudo(
        cliente=cliente,
        fecha=FECHA,
        cuenta=CuentaBancaria.objects.get(codigo="BC"),
        aplicaciones=[{"documento": doc, "valor_aplicado": D("100000")}],
        usuario=None,
    )
    factura = FacturaEgreso.objects.create(
        empresa=zeo,
        proveedor=ProveedorFactory(),
        categoria=CategoriaEgreso.objects.filter(activo=True).first(),
        numero=f"FP{n}",
        fecha_emision=FECHA,
        fecha_vencimiento=FECHA + datetime.timedelta(days=30),
        subtotal=1000000,
        iva=190000,
        total=1190000,
        concepto="Licencia de prueba",
    )
    egresos.guardar_egreso(
        datos={"factura": factura, "fecha": FECHA, "concepto": f"Pago {n}", "valor": D("200000"), "retencion": D("0")},
        usuario=usuario,
    )


def _contar(api, url: str) -> int:
    with CaptureQueriesContext(connection) as consultas:
        respuesta = api.get(url)
    assert respuesta.status_code == 200, (url, respuesta.status_code, respuesta.content[:300])
    return len(consultas)


@pytest.fixture
def con_datos(api_admin, admin_user):
    assert CategoriaConcepto.objects.exists()

    def _crear(desde: int, hasta: int):
        for n in range(desde, hasta):
            _unidad(n, admin_user)

    return _crear


@pytest.mark.parametrize("url", ENDPOINTS)
def test_las_listas_no_repiten_consultas_por_fila(api_admin, con_datos, url):
    con_datos(0, 2)
    _contar(api_admin, url)  # la primera llamada carga los permisos del usuario
    pocas = _contar(api_admin, url)
    con_datos(2, 6)
    muchas = _contar(api_admin, url)
    assert muchas == pocas, f"{url}: {pocas} consultas con 2 registros y {muchas} con 6 (consulta repetida por fila)"
