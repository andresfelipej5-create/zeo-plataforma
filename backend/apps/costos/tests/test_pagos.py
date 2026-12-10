"""E4-2: pagos a proveedores con aplicación. Reglas de dinero con casos borde (CA-05, sobrepago, parcial, anular)."""

import datetime
from decimal import Decimal

import pytest

from apps.catalogos.models import CuentaBancaria
from apps.core.models import Empresa
from apps.costos import services
from apps.costos.models import CostoProyecto
from apps.costos.selectors import con_saldo, pagado_de
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.tests.factories import ProveedorFactory

from .factories import CostoFactory

pytestmark = pytest.mark.django_db

D = Decimal
FECHA = datetime.date(2026, 10, 5)


def pagar(proveedor, *aplicaciones, **extra):
    return services.registrar_pago_proveedor(
        proveedor=proveedor,
        fecha=FECHA,
        aplicaciones=[{"costo": c, "valor": D(v)} for c, v in aplicaciones],
        usuario=None,
        **extra,
    )


def saldo(costo):
    return con_saldo(CostoProyecto.objects.filter(pk=costo.pk)).get().saldo


def test_un_pago_que_cubre_dos_costos_los_deja_en_cero():
    """CA-05."""
    prov = ProveedorFactory()
    a = CostoFactory(proveedor=prov, valor=500000)
    b = CostoFactory(proveedor=prov, valor=300000)
    pago = pagar(prov, (a, "500000"), (b, "300000"), cuenta=CuentaBancaria.objects.get(codigo="BC"))
    assert pago.valor == D("800000.00")  # el sistema suma: la persona no digita el total
    assert pago.empresa.codigo == "ZEO"
    assert saldo(a) == 0 and saldo(b) == 0


def test_pago_parcial_deja_saldo():
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov, valor=500000)
    pagar(prov, (costo, "200000.50"))
    assert saldo(costo) == D("299999.50")
    pagar(prov, (costo, "299999.50"))
    assert saldo(costo) == 0


def test_sobrepago_falla_con_mensaje_claro_y_no_guarda_nada():
    prov = ProveedorFactory()
    a = CostoFactory(proveedor=prov, valor=500000, descripcion="Asistente Ana")
    b = CostoFactory(proveedor=prov, valor=100000)
    pagar(prov, (a, "400000"))
    with pytest.raises(
        services.ErrorCosto, match=r"le quedan \$100\.000 por pagar; no se le pueden aplicar \$100\.001"
    ):
        pagar(prov, (b, "100000"), (a, "100001"))
    assert saldo(b) == D("100000.00")  # el pago completo se deshizo
    assert pagado_de(a) == D("400000.00")


def test_costo_de_otro_proveedor_o_anulado_falla():
    prov = ProveedorFactory()
    ajeno = CostoFactory()
    with pytest.raises(services.ErrorCosto, match="otro proveedor"):
        pagar(prov, (ajeno, "1000"))
    anulado = CostoFactory(proveedor=prov, activo=False)
    with pytest.raises(services.ErrorCosto, match="anulado"):
        pagar(prov, (anulado, "1000"))


def test_un_pago_no_mezcla_empresas():
    prov = ProveedorFactory()
    zeo = CostoFactory(proveedor=prov)
    jb = CostoFactory(proveedor=prov, proyecto=ProyectoFactory(empresa=Empresa.objects.get(codigo="JB")))
    with pytest.raises(services.ErrorCosto, match="una sola empresa"):
        pagar(prov, (zeo, "1000"), (jb, "1000"))


def test_valores_cero_repetidos_o_vacio_fallan():
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov)
    with pytest.raises(services.ErrorCosto, match="mayor que cero"):
        pagar(prov, (costo, "0"))
    with pytest.raises(services.ErrorCosto, match="una sola vez"):
        pagar(prov, (costo, "1"), (costo, "1"))
    with pytest.raises(services.ErrorCosto, match="al menos un costo"):
        pagar(prov)


def test_anular_pago_devuelve_el_saldo():
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov, valor=500000)
    pago = pagar(prov, (costo, "500000"))
    services.anular_pago(pago, None)
    assert saldo(costo) == D("500000.00")
    with pytest.raises(services.ErrorCosto, match="ya estaba anulado"):
        services.anular_pago(pago, None)
    pagar(prov, (costo, "500000"))  # se puede volver a pagar
    assert saldo(costo) == 0


def test_costo_con_pagos_protege_su_valor_y_no_se_anula():
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov, valor=500000)
    pagar(prov, (costo, "300000"))
    with pytest.raises(services.ErrorCosto, match=r"ya se le pagaron \$300\.000"):
        services.guardar_costo(datos={"valor": D("200000")}, usuario=None, costo=costo)
    with pytest.raises(services.ErrorCosto, match="no se cambia de proveedor"):
        services.guardar_costo(datos={"proveedor": ProveedorFactory()}, usuario=None, costo=costo)
    with pytest.raises(services.ErrorCosto, match="Anule primero el pago"):
        services.anular_costo(costo, None)
    # Subir el valor o bajarlo hasta lo pagado sí se puede.
    services.guardar_costo(datos={"valor": D("300000")}, usuario=None, costo=costo)
    assert saldo(costo) == 0
