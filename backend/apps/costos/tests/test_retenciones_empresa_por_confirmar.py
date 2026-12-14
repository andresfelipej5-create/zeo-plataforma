"""B-4 (retenciones a proveedores), B-5 (empresa que paga) y B-9 (por pagar "por confirmar"). Datos inventados."""

import datetime
from decimal import Decimal

import pytest

from apps.core import revision
from apps.core.models import Empresa
from apps.costos import selectors, services
from apps.costos.models import CostoProyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.reportes import selectors as cartera
from apps.terceros.tests.factories import ProveedorFactory

from .factories import CostoFactory

pytestmark = pytest.mark.django_db

D = Decimal
FECHA = datetime.date(2026, 10, 5)
HOY = datetime.date(2026, 10, 20)


def empresa(codigo):
    return Empresa.objects.get(codigo=codigo)


def fila(costo):
    return selectors.con_saldo(CostoProyecto.objects.filter(pk=costo.pk)).get()


def pagar(costo, valor, **retenciones):
    return services.registrar_pago_proveedor(
        proveedor=costo.proveedor,
        fecha=FECHA,
        aplicaciones=[{"costo": costo, "valor": D(valor), **{k: D(v) for k, v in retenciones.items()}}],
        usuario=None,
    )


# --- B-4 ----------------------------------------------------------------------------------------------------------


def test_pago_con_retenciones_deja_el_costo_en_cero_y_el_pago_es_solo_el_dinero():
    costo = CostoFactory(valor=1000000)
    pago = pagar(costo, "950340", retencion_fuente="40000", retencion_ica="9660")
    assert pago.valor == D("950340.00")  # lo que salió del banco
    f = fila(costo)
    assert (f.pagado, f.retenido, f.saldo) == (D("1000000.00"), D("49660.00"), 0)
    assert selectors.pagado_de(costo) == D("1000000.00")


def test_dinero_mas_retenciones_no_pasa_el_saldo():
    costo = CostoFactory(valor=100000)
    with pytest.raises(services.ErrorCosto, match="dinero \\+ retenciones"):
        pagar(costo, "99000", retencion_ica="1001")
    assert fila(costo).saldo == D("100000.00")


def test_anular_el_pago_devuelve_dinero_y_retenciones():
    costo = CostoFactory(valor=100000)
    pago = pagar(costo, "96000", retencion_fuente="4000")
    services.anular_pago(pago, None)
    assert fila(costo).saldo == D("100000.00")


def test_cartera_muestra_las_retenciones_en_el_historial_y_el_flujo_solo_el_dinero():
    costo = CostoFactory(valor=100000, fecha=FECHA)
    pagar(costo, "96000", retencion_fuente="4000")
    movimientos = cartera.movimientos_costo(costo)
    assert (movimientos[0]["valor"], movimientos[0]["retenciones"]) == (D("96000.00"), D("4000.00"))
    octubre = cartera.flujo_mensual({}, HOY)[-1]
    assert octubre["pagado"] == D("96000.00")


def test_api_pago_con_retenciones(api_admin):
    costo = CostoFactory(valor=100000)
    r = api_admin.post(
        "/api/v1/pagos-proveedor/",
        {
            "proveedor": costo.proveedor_id,
            "fecha": "2026-10-05",
            "aplicaciones": [{"costo": costo.pk, "valor": "99034", "retencion_ica": "966"}],
        },
        format="json",
    )
    assert r.status_code == 201, r.data
    assert r.data["valor"] == "99034.00"
    assert r.data["aplicaciones"][0]["retencion_ica"] == "966.00"
    assert fila(costo).saldo == 0


# --- B-5 ----------------------------------------------------------------------------------------------------------


def test_por_defecto_la_empresa_del_costo_es_la_del_proyecto():
    trabajo_jb = ProyectoFactory(empresa=empresa("JB"))
    datos = {"proyecto": trabajo_jb, "proveedor": ProveedorFactory(), "categoria": CostoFactory().categoria,
             "valor": D("1000"), "fecha": FECHA}  # fmt: skip
    costo = services.guardar_costo(datos=datos, usuario=None)
    assert costo.empresa.codigo == "JB"


def test_zeo_paga_un_costo_de_un_trabajo_de_jb():
    trabajo_jb = ProyectoFactory(empresa=empresa("JB"))
    datos = {"proyecto": trabajo_jb, "proveedor": ProveedorFactory(), "categoria": CostoFactory().categoria,
             "valor": D("1000"), "fecha": FECHA, "empresa": empresa("ZEO")}  # fmt: skip
    costo = services.guardar_costo(datos=datos, usuario=None)
    assert (costo.empresa.codigo, costo.proyecto.empresa.codigo) == ("ZEO", "JB")
    # Editar otro campo no le devuelve la empresa del proyecto.
    costo = services.guardar_costo(datos={"descripcion": "Asistente"}, usuario=None, costo=costo)
    assert costo.empresa.codigo == "ZEO"
    # El pago sale de ZËO.
    assert pagar(costo, "1000").empresa.codigo == "ZEO"


def test_con_pagos_no_se_cambia_la_empresa_que_paga():
    costo = CostoFactory(valor=1000)
    pagar(costo, "500")
    with pytest.raises(services.ErrorCosto, match="empresa que paga"):
        services.guardar_costo(datos={"empresa": empresa("JB")}, usuario=None, costo=costo)


def test_api_costo_con_empresa_que_paga(api_admin):
    trabajo_jb = ProyectoFactory(empresa=empresa("JB"))
    base = CostoFactory()
    r = api_admin.post(
        "/api/v1/costos/",
        {"proyecto": trabajo_jb.pk, "proveedor": base.proveedor_id, "categoria": base.categoria_id, "valor": "2000",
         "fecha": "2026-10-05", "empresa": empresa("ZEO").pk},
        format="json",
    )  # fmt: skip
    assert r.status_code == 201, r.data
    assert r.data["empresa_codigo"] == "ZEO"


# --- B-9 ----------------------------------------------------------------------------------------------------------


def test_por_confirmar_va_aparte_en_cuentas_por_pagar():
    prov = ProveedorFactory(dias_credito=5)
    normal = CostoFactory(proveedor=prov, valor=100000, fecha=FECHA)
    dudoso = CostoFactory(proveedor=prov, valor=40000, fecha=FECHA)
    revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO, detalle="P05/10/26 sin egreso")
    datos = selectors.cuentas_por_pagar(selectors.con_saldo(CostoProyecto.objects.all()), HOY)
    assert (datos["saldo"], datos["vencido"], datos["por_confirmar"]) == (D("100000"), D("100000"), D("40000"))
    g = datos["proveedores"][0]
    assert (g["saldo"], g["por_confirmar"], g["costos"]) == (D("100000"), D("40000"), 2)
    assert fila(dudoso).saldo == D("40000.00")  # el costo conserva su saldo: no se inventa el pago
    assert fila(normal).por_confirmar is False


def test_por_confirmar_no_suma_en_cartera_ni_en_alertas():
    prov = ProveedorFactory(dias_credito=5)
    CostoFactory(proveedor=prov, valor=100000, fecha=FECHA)
    dudoso = CostoFactory(proveedor=prov, valor=40000, fecha=FECHA)
    revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO)
    items = cartera.por_pagar({}, HOY)
    assert sorted(i["por_confirmar"] for i in items) == [False, True]  # se lista, marcado
    t = cartera.totales(items)
    assert (t["saldo"], t["vencido"], t["cantidad"]) == (D("100000"), D("100000"), 1)
    assert (t["por_confirmar"], t["por_confirmar_cantidad"]) == (D("40000.00"), 1)
    assert sum(e["saldo"] for e in cartera.edades(items)) == D("100000")
    assert cartera.por_tercero(items)[0]["saldo"] == D("100000")
    vencidos = [a for a in cartera.alertas([], items, HOY) if a["texto"].endswith("vencido a proveedores")]
    assert vencidos[0]["valor"] == D("100000")
    assert cartera.proyeccion([], items, HOY)["sale"] == D("100000")


def test_al_resolver_la_marca_vuelve_al_por_pagar():
    dudoso = CostoFactory(valor=40000, fecha=FECHA)
    marca = revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO)
    revision.resolver(marca, usuario=None, resolucion="Johan confirma que se debe")
    t = cartera.totales(cartera.por_pagar({}, HOY))
    assert (t["saldo"], t["por_confirmar"]) == (D("40000"), 0)


def test_costo_sin_proyecto_no_rompe_cartera():
    """Los importados que no se pudieron enlazar quedan sin proyecto (permitido en el modelo)."""
    costo = CostoFactory(valor=1000, fecha=FECHA)
    CostoProyecto.objects.filter(pk=costo.pk).update(proyecto=None)
    items = cartera.por_pagar({}, HOY)
    assert items[0]["proyecto_referencia"] == ""


# --- T-60: resolver lo «por confirmar» desde la plataforma -------------------------------------------------------


def test_confirmar_deuda_lo_devuelve_a_lo_que_se_debe():
    dudoso = CostoFactory(valor=40000, fecha=FECHA)
    revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO)
    services.confirmar_deuda(dudoso, usuario=None)
    assert fila(dudoso).por_confirmar is False
    assert revision.MarcaRevision.objects.get(object_id=dudoso.pk).resuelta
    with pytest.raises(services.ErrorCosto, match="no estaba por confirmar"):
        services.confirmar_deuda(dudoso, usuario=None)


def test_pagarlo_completo_resuelve_la_marca_y_un_abono_no():
    dudoso = CostoFactory(valor=40000, fecha=FECHA)
    revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO)
    pagar(dudoso, "10000")
    assert fila(dudoso).por_confirmar is True  # un abono no despeja la duda
    pagar(dudoso, "28000", retencion_fuente="2000")
    assert fila(dudoso).por_confirmar is False
    assert "Se registró su pago" in revision.MarcaRevision.objects.get().resolucion


def test_api_confirmar_deuda(api_operacion, api_contabilidad):
    dudoso = CostoFactory(valor=40000, fecha=FECHA)
    revision.marcar(dudoso, revision.PAGADO_SIN_EGRESO)
    url = f"/api/v1/costos/{dudoso.pk}/confirmar-deuda/"
    assert api_contabilidad.post(url).status_code == 403
    r = api_operacion.post(url)
    assert r.status_code == 200
    assert r.json()["por_confirmar"] is False
    assert api_operacion.post(url).status_code == 400
