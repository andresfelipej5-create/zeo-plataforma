"""T-56: cargar facturas de compra de la DIAN (por pagar en Egresos o costo de un trabajo) y pagarlas.

XML SINTÉTICOS: NIT y nombres inventados (CLAUDE.md §6).
"""

import datetime
import json
from decimal import Decimal

import pytest

from apps.catalogos.models import CategoriaConcepto
from apps.core.models import Empresa
from apps.costos.models import CostoProyecto
from apps.costos.tests.factories import CostoFactory
from apps.egresos import compras, selectors, services
from apps.egresos.models import CategoriaEgreso, FacturaEgreso
from apps.facturacion.tests.test_factura_dian import adjunto_xml, cufe_n, factura_xml
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.models import Proveedor
from apps.terceros.services import calcular_dv_nit
from apps.terceros.tests.factories import ProveedorFactory

from .factories import EgresoFactory

pytestmark = pytest.mark.django_db

NIT_PROVEEDOR = "830777888"  # inventado
LEER = "/api/v1/facturas-egreso/leer-dian/"
REGISTRAR = "/api/v1/facturas-egreso/registrar-dian/"


@pytest.fixture
def nit_zeo():
    zeo = Empresa.objects.get(codigo="ZEO")
    if not zeo.numero_documento:
        zeo.numero_documento = "900123456"  # inventado
        zeo.save(update_fields=["numero_documento"])
    return zeo.numero_documento


def compra(nit_zeo, n=1, **kwargs) -> bytes:
    """Factura que el proveedor (emisor) le hace a ZËO (adquiriente)."""
    return adjunto_xml(
        factura_xml(nit_emisor=NIT_PROVEEDOR, nit_cliente=nit_zeo, numero=f"FP{n}", cufe=cufe_n(n), **kwargs)
    ).encode()


def servicios():
    return CategoriaEgreso.objects.get(codigo="SERVICIOS")


def test_proveedor_nuevo_queda_listo_si_se_elige_la_categoria(nit_zeo):
    r = compras.revisar_compras([("fp1.xml", compra(nit_zeo))])
    fila = r["filas"][0]
    assert fila["bloqueos"] == []
    assert fila["estado"] == "ELEGIR"  # proveedor nuevo: no hay categoría que proponer
    assert fila["plataforma"]["crear_proveedor"]["numero_documento"] == NIT_PROVEEDOR
    assert fila["plataforma"]["total"] == Decimal("1190000.00")
    assert fila["plataforma"]["concepto"] == "Fotografía publicitaria"
    assert Proveedor.objects.count() == 0  # revisar no guarda


def test_registrar_como_egreso_por_pagar_crea_proveedor_y_factura(nit_zeo, admin_user):
    archivos = [("fp1.xml", compra(nit_zeo))]
    clave = compras.revisar_compras(archivos)["filas"][0]["clave"]
    resultado = compras.registrar_compras(
        archivos, {clave: {"tipo": "EGRESO", "categoria": servicios().pk}}, admin_user
    )[0]
    assert resultado["estado"] == "REGISTRADA", resultado
    assert "se creó el proveedor EMISOR DE PRUEBA" in resultado["mensaje"]
    proveedor = Proveedor.objects.get(numero_documento=NIT_PROVEEDOR)
    assert proveedor.digito_verificacion == calcular_dv_nit(NIT_PROVEEDOR)
    factura = selectors.facturas_con_saldo(FacturaEgreso.objects.all()).get()
    assert (factura.proveedor, factura.numero, factura.subtotal, factura.iva, factura.total, factura.saldo) == (
        proveedor,
        "FP1",
        Decimal("1000000.00"),
        Decimal("190000.00"),
        Decimal("1190000.00"),
        Decimal("1190000.00"),
    )
    assert factura.fecha_vencimiento == datetime.date(2026, 10, 31)  # la de la factura
    # La segunda vez se propone la misma categoría (LISTA) y avisa que ya está registrada.
    fila = compras.revisar_compras(archivos)["filas"][0]
    assert fila["estado"] == "YA_REGISTRADA"
    otra = compras.revisar_compras([("fp2.xml", compra(nit_zeo, 2))])["filas"][0]
    assert (otra["estado"], otra["destino_sugerido"]["categoria"]) == ("LISTA", servicios().pk)


def test_registrar_como_costo_de_un_trabajo(nit_zeo, admin_user):
    proyecto = ProyectoFactory()
    asist = CategoriaConcepto.objects.get(codigo="ASIST")
    archivos = [("fp1.xml", compra(nit_zeo))]
    clave = compras.revisar_compras(archivos)["filas"][0]["clave"]
    destino = {"tipo": "COSTO", "proyecto": proyecto.pk, "categoria": asist.pk}
    resultado = compras.registrar_compras(archivos, {clave: destino}, admin_user)[0]
    assert resultado["estado"] == "REGISTRADA", resultado
    costo = CostoProyecto.objects.get()
    assert (costo.proyecto, costo.valor, costo.numero_documento, costo.empresa.codigo) == (
        proyecto,
        Decimal("1190000.00"),
        "FP1",
        "ZEO",
    )
    assert "Antes de IVA $1.000.000 · IVA $190.000" in costo.notas
    assert FacturaEgreso.objects.count() == 0
    # Ya registrada como costo: no se vuelve a cargar.
    assert compras.revisar_compras(archivos)["filas"][0]["estado"] == "YA_REGISTRADA"


def test_factura_que_no_es_para_la_empresa_o_es_una_venta(nit_zeo):
    ajena = adjunto_xml(factura_xml(nit_emisor=NIT_PROVEEDOR, nit_cliente="800999000", numero="X1")).encode()
    fila = compras.revisar_compras([("x.xml", ajena)])["filas"][0]
    assert fila["estado"] == "BLOQUEADA"
    assert "no para una empresa de la plataforma" in fila["bloqueos"][-1]
    venta = adjunto_xml(factura_xml(nit_emisor=nit_zeo, numero="ZEO1")).encode()
    fila = compras.revisar_compras([("v.xml", venta)])["filas"][0]
    assert any("es una venta" in b for b in fila["bloqueos"])


def test_proveedor_existente_sugiere_concepto_de_costo(nit_zeo):
    proveedor = ProveedorFactory(numero_documento=NIT_PROVEEDOR)
    CostoFactory(proveedor=proveedor, categoria=CategoriaConcepto.objects.get(codigo="ASIST"))
    fila = compras.revisar_compras([("fp1.xml", compra(nit_zeo))])["filas"][0]
    assert fila["plataforma"]["proveedor"]["id"] == proveedor.pk
    assert fila["plataforma"]["categoria_costo_sugerida"] == CategoriaConcepto.objects.get(codigo="ASIST").pk


def test_sin_permiso_de_crear_proveedor_no_queda_nada(nit_zeo, django_user_model):
    from django.contrib.auth.models import Permission

    usuario = django_user_model.objects.create_user("sin_proveedores", password="x")
    usuario.user_permissions.add(*Permission.objects.filter(codename="add_facturaegreso"))
    usuario = django_user_model.objects.get(pk=usuario.pk)
    archivos = [("fp1.xml", compra(nit_zeo))]
    clave = compras.revisar_compras(archivos)["filas"][0]["clave"]
    resultado = compras.registrar_compras(archivos, {clave: {"tipo": "EGRESO", "categoria": servicios().pk}}, usuario)
    assert resultado[0]["estado"] == "ERROR"
    assert "permiso para crear proveedores" in resultado[0]["mensaje"]
    assert FacturaEgreso.objects.count() == 0


# --- Pagar la factura con egresos ----------------------------------------------------------------------------------


@pytest.fixture
def factura(admin_user):
    return FacturaEgreso.objects.create(
        empresa=Empresa.objects.get(codigo="ZEO"),
        proveedor=ProveedorFactory(),
        categoria=servicios(),
        numero="FP9",
        fecha_emision=datetime.date(2026, 10, 1),
        fecha_vencimiento=datetime.date(2026, 10, 31),
        subtotal=1000000,
        iva=190000,
        total=1190000,
        concepto="Licencia de prueba",
    )


def _pagar(factura, usuario, valor, retencion="0", **extra):
    return services.guardar_egreso(
        datos={
            "factura": factura,
            "fecha": datetime.date(2026, 10, 20),
            "concepto": f"Pago {factura.numero}",
            "valor": Decimal(valor),
            "retencion": Decimal(retencion),
            **extra,
        },
        usuario=usuario,
    )


def test_pago_con_retencion_baja_el_saldo_y_toma_los_datos_de_la_factura(factura, admin_user):
    egreso = _pagar(factura, admin_user, "1150000", "40000")
    assert (egreso.empresa, egreso.proveedor, egreso.categoria) == (
        factura.empresa,
        factura.proveedor,
        factura.categoria,
    )
    assert selectors.facturas_con_saldo(FacturaEgreso.objects.all()).get().saldo == Decimal("0.00")


def test_pago_no_pasa_el_saldo(factura, admin_user):
    _pagar(factura, admin_user, "1000000")
    with pytest.raises(services.ErrorEgreso, match="le faltan"):
        _pagar(factura, admin_user, "200000")


def test_retencion_sin_factura_no_se_permite(admin_user):
    with pytest.raises(services.ErrorEgreso, match="solo aplica"):
        services.guardar_egreso(
            datos={
                "empresa": Empresa.objects.get(codigo="ZEO"),
                "categoria": servicios(),
                "fecha": datetime.date(2026, 10, 5),
                "concepto": "Algo",
                "valor": Decimal("100"),
                "retencion": Decimal("10"),
            },
            usuario=admin_user,
        )


def test_factura_con_pagos_no_se_anula(factura, admin_user):
    _pagar(factura, admin_user, "100000")
    with pytest.raises(services.ErrorEgreso, match="ya tiene pagos"):
        services.anular_factura_egreso(factura, admin_user)


def test_categoria_sugerida_es_la_ultima(admin_user):
    proveedor = ProveedorFactory()
    EgresoFactory(proveedor=proveedor, categoria=servicios(), fecha=datetime.date(2026, 9, 1))
    otra = CategoriaEgreso.objects.exclude(pk=servicios().pk).first()
    EgresoFactory(proveedor=proveedor, categoria=otra, fecha=datetime.date(2026, 10, 1))
    assert selectors.categoria_sugerida(proveedor.pk) == otra.pk


# --- API -----------------------------------------------------------------------------------------------------------


def _archivo(contenido: bytes, nombre: str):
    import io

    a = io.BytesIO(contenido)
    a.name = nombre
    return a


def test_api_leer_registrar_listar_y_pagar(api_operacion, nit_zeo):
    r = api_operacion.post(LEER, {"archivo": [_archivo(compra(nit_zeo), "fp1.xml")]}, format="multipart")
    assert r.status_code == 200, r.content
    clave = r.json()["filas"][0]["clave"]
    elecciones = json.dumps({clave: {"tipo": "EGRESO", "categoria": servicios().pk}})
    r = api_operacion.post(
        REGISTRAR, {"archivo": [_archivo(compra(nit_zeo), "fp1.xml")], "elecciones": elecciones}, format="multipart"
    )
    assert r.status_code == 200, r.content
    assert r.json()["resultados"][0]["estado"] == "REGISTRADA"

    lista = api_operacion.get("/api/v1/facturas-egreso/?pendientes=true").json()["results"]
    assert [(f["numero"], f["pagado"], f["saldo"]) for f in lista] == [("FP1", "0.00", "1190000.00")]
    pago = api_operacion.post(
        "/api/v1/egresos/",
        {
            "empresa": "ZEO",
            "factura": lista[0]["id"],
            "fecha": "2026-11-05",
            "concepto": "Pago FP1",
            "valor": "1190000.00",
        },
        format="json",
    )
    assert pago.status_code == 201, pago.content
    assert api_operacion.get("/api/v1/facturas-egreso/?pendientes=true").json()["results"] == []


def test_api_elecciones_invalidas(api_operacion, nit_zeo):
    for malas in ("{}", '{"x": {"tipo": "OTRO"}}', '{"x": {"tipo": "COSTO", "categoria": 1}}'):
        r = api_operacion.post(
            REGISTRAR, {"archivo": [_archivo(compra(nit_zeo), "fp1.xml")], "elecciones": malas}, format="multipart"
        )
        assert r.status_code == 400, malas


def test_api_permisos(api_contabilidad, api, nit_zeo):
    for url in (LEER, REGISTRAR):
        assert (
            api_contabilidad.post(
                url, {"archivo": [_archivo(compra(nit_zeo), "a.xml")]}, format="multipart"
            ).status_code
            == 403
        )
        assert api.post(url, {}, format="multipart").status_code in (401, 403)
    assert api_contabilidad.get("/api/v1/facturas-egreso/").status_code == 200
