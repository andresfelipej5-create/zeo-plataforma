"""E4-1..E4-3: API de costos, sugerencias desde la cotización, pagos y permisos por rol."""

import datetime

import pytest

from apps.catalogos.models import CategoriaConcepto, CuentaBancaria
from apps.core.models import Empresa
from apps.proyectos.models import Proyecto
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.tests.factories import ClienteFactory, ProveedorFactory

from .factories import CostoFactory

pytestmark = pytest.mark.django_db

COSTOS = "/api/v1/costos/"
PAGOS = "/api/v1/pagos-proveedor/"


def cat(codigo):
    return CategoriaConcepto.objects.get(codigo=codigo)


def nuevo_costo(proyecto, proveedor, **extra):
    return {
        "proyecto": proyecto.pk,
        "proveedor": proveedor.pk,
        "categoria": cat("TRANSP").pk,
        "descripcion": "Camioneta",
        "valor": "350000",
        "fecha": "2026-09-20",
        **extra,
    }


# --- Costos (E4-1) -----------------------------------------------------------------------------------------------


def test_crear_costo_toma_la_empresa_del_proyecto(api_operacion):
    proyecto = ProyectoFactory(empresa=Empresa.objects.get(codigo="JB"))
    prov = ProveedorFactory(condicion_pago="DIAS_CREDITO", dias_credito=30)
    r = api_operacion.post(COSTOS, nuevo_costo(proyecto, prov), format="json")
    assert r.status_code == 201, r.content
    datos = r.json()
    assert datos["empresa_codigo"] == "JB"
    assert (datos["pagado"], datos["saldo"]) == ("0.00", "350000.00")
    assert datos["vencimiento"] == "2026-10-20"
    assert datos["proveedor_nombre"] == prov.nombre


def test_proveedor_desactivado_no_se_usa(api_operacion):
    r = api_operacion.post(COSTOS, nuevo_costo(ProyectoFactory(), ProveedorFactory(activo=False)), format="json")
    assert r.status_code == 400
    assert "desactivado" in str(r.json()["detail"])


def test_lista_por_proyecto_y_resumen(api_operacion):
    proyecto = ProyectoFactory()
    CostoFactory(proyecto=proyecto, valor=100000)
    CostoFactory(proyecto=proyecto, valor=250000)
    CostoFactory(proyecto=proyecto, valor=999, activo=False)
    CostoFactory(valor=7)  # otro proyecto
    r = api_operacion.get(COSTOS, {"proyecto": proyecto.pk, "activo": "true"})
    assert r.json()["count"] == 2
    r = api_operacion.get(f"{COSTOS}resumen/", {"proyecto": proyecto.pk, "activo": "true"})
    assert r.json() == {"cantidad": 2, "valor": "350000.00", "pagado": "0.00", "saldo": "350000.00"}


def test_filtro_por_empresa_y_con_saldo(api_operacion):
    jb = CostoFactory(proyecto=ProyectoFactory(empresa=Empresa.objects.get(codigo="JB")))
    CostoFactory()
    r = api_operacion.get(COSTOS, {"empresa": "JB"})
    assert [c["id"] for c in r.json()["results"]] == [jb.pk]
    r = api_operacion.get(COSTOS, {"con_saldo": "false"})
    assert r.json()["count"] == 0


def aprobar_cotizacion_con_proveedores(api, prov_a, prov_b):
    """Cotización con: 2 asistentes de A, 1 transporte de A, equipo propio, y un ítem de B sin costo estimado."""
    items = [
        {
            "categoria": cat("ASIST").pk,
            "descripcion": "Asistente",
            "cantidad": "2",
            "valor_unitario": "500000",
            "fuente": "PROVEEDOR",
            "proveedor": prov_a.pk,
            "costo_unitario_estimado": "300000",
        },
        {
            "categoria": cat("ASIST").pk,
            "descripcion": "Asistente extra",
            "cantidad": "1",
            "valor_unitario": "400000",
            "fuente": "PROVEEDOR",
            "proveedor": prov_a.pk,
            "costo_unitario_estimado": "250000",
        },
        {
            "categoria": cat("TRANSP").pk,
            "descripcion": "Van",
            "cantidad": "1",
            "valor_unitario": "200000",
            "fuente": "PROVEEDOR",
            "proveedor": prov_a.pk,
            "costo_unitario_estimado": "150000",
        },
        {
            "categoria": cat("EQPO").pk,
            "descripcion": "Luces",
            "cantidad": "1",
            "valor_unitario": "800000",
            "fuente": "PROPIO",
            "costo_unitario_estimado": "100000",
        },
        {
            "categoria": cat("ESPACIO").pk,
            "descripcion": "Estudio",
            "cantidad": "1",
            "valor_unitario": "600000",
            "fuente": "PROVEEDOR",
            "proveedor": prov_b.pk,
        },
    ]
    cuerpo = {"empresa": "ZEO", "fecha": "2026-09-01", "cliente": ClienteFactory().pk, "items": items}
    r = api.post("/api/v1/cotizaciones/", cuerpo, format="json")
    assert r.status_code == 201, r.content
    cot = r.json()["id"]
    r = api.post(f"/api/v1/cotizaciones/{cot}/aprobar/", {"fecha_inicio": "2026-09-15"}, format="json")
    assert r.status_code == 200, r.content
    return Proyecto.objects.get(cotizacion_id=cot)


def test_sugeridos_coinciden_con_los_items_y_se_registran(api_operacion):
    """Criterio de E4-1: una sugerencia por proveedor + concepto, con cantidad × costo unitario; propio no cuenta."""
    a, b = ProveedorFactory(nombre="PROV A"), ProveedorFactory(nombre="PROV B")
    proyecto = aprobar_cotizacion_con_proveedores(api_operacion, a, b)
    r = api_operacion.get(f"{COSTOS}sugeridos/", {"proyecto": proyecto.pk})
    assert r.status_code == 200
    sug = {(s["proveedor_nombre"], s["categoria_nombre"]): s for s in r.json()}
    assert set(sug) == {("PROV A", "Asistencia"), ("PROV A", "Transporte"), ("PROV B", "Espacio")}
    assert sug[("PROV A", "Asistencia")]["valor"] == "850000.00"  # 2×300.000 + 1×250.000
    assert sug[("PROV A", "Asistencia")]["descripcion"] == "Asistente · Asistente extra"
    assert sug[("PROV A", "Transporte")]["valor"] == "150000.00"
    assert sug[("PROV B", "Espacio")]["items_sin_costo"] == 1
    assert sug[("PROV A", "Asistencia")]["fecha"] == "2026-09-15"
    assert not any(s["ya_registrado"] for s in sug.values())

    s = sug[("PROV A", "Asistencia")]
    cuerpo = {
        "proyecto": proyecto.pk,
        "costos": [{k: s[k] for k in ("proveedor", "categoria", "descripcion", "valor", "fecha")}],
    }
    r = api_operacion.post(f"{COSTOS}registrar-varios/", cuerpo, format="json")
    assert r.status_code == 201, r.content
    r = api_operacion.get(f"{COSTOS}sugeridos/", {"proyecto": proyecto.pk})
    marcados = {s["categoria_nombre"]: s["ya_registrado"] for s in r.json() if s["proveedor_nombre"] == "PROV A"}
    assert marcados == {"Asistencia": True, "Transporte": False}


def test_proyecto_sin_cotizacion_no_tiene_sugeridos(api_operacion):
    r = api_operacion.get(f"{COSTOS}sugeridos/", {"proyecto": ProyectoFactory().pk})
    assert r.json() == []
    assert api_operacion.get(f"{COSTOS}sugeridos/").status_code == 400


# --- Pagos (E4-2) ------------------------------------------------------------------------------------------------


def test_registrar_pago_por_api_y_ver_por_pagar(api_operacion):
    prov = ProveedorFactory(condicion_pago="DIAS_CREDITO", dias_credito=10)
    a = CostoFactory(proveedor=prov, valor=500000, fecha=datetime.date(2026, 9, 1))
    b = CostoFactory(proveedor=prov, valor=300000, fecha=datetime.date(2026, 9, 1))
    cuerpo = {
        "proveedor": prov.pk,
        "fecha": "2026-10-01",
        "cuenta": CuentaBancaria.objects.get(codigo="BC").pk,
        "referencia": "Transferencia 123",
        "aplicaciones": [{"costo": a.pk, "valor": "500000"}, {"costo": b.pk, "valor": "100000"}],
    }
    r = api_operacion.post(PAGOS, cuerpo, format="json")
    assert r.status_code == 201, r.content
    pago = r.json()
    assert pago["valor"] == "600000.00"
    assert pago["cuenta_nombre"] == "Bancolombia"
    assert len(pago["aplicaciones"]) == 2

    r = api_operacion.get(f"{COSTOS}por-pagar/")
    datos = r.json()
    assert datos["saldo"] == "200000.00"
    assert datos["proveedores"][0]["proveedor"] == prov.pk
    assert api_operacion.get(PAGOS, {"proyecto": a.proyecto_id}).json()["count"] == 1


def test_sobrepago_por_api_responde_400_con_mensaje(api_operacion):
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov, valor=100000)
    cuerpo = {"proveedor": prov.pk, "fecha": "2026-10-01", "aplicaciones": [{"costo": costo.pk, "valor": "150000"}]}
    r = api_operacion.post(PAGOS, cuerpo, format="json")
    assert r.status_code == 400
    assert "le quedan $100.000 por pagar" in r.json()["detail"]


def test_los_pagos_no_se_editan_ni_se_borran(api_admin):
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov)
    cuerpo = {"proveedor": prov.pk, "fecha": "2026-10-01", "aplicaciones": [{"costo": costo.pk, "valor": "1000"}]}
    pago = api_admin.post(PAGOS, cuerpo, format="json").json()
    assert api_admin.patch(f"{PAGOS}{pago['id']}/", {"referencia": "x"}, format="json").status_code == 405
    assert api_admin.delete(f"{PAGOS}{pago['id']}/").status_code == 405
    assert api_admin.delete(f"{COSTOS}{costo.pk}/").status_code == 405


# --- Permisos por rol --------------------------------------------------------------------------------------------


def test_contabilidad_solo_consulta(api_contabilidad):
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov)
    assert api_contabilidad.get(COSTOS).status_code == 200
    assert api_contabilidad.get(f"{COSTOS}por-pagar/").status_code == 200
    assert api_contabilidad.get(PAGOS).status_code == 200
    assert api_contabilidad.post(COSTOS, nuevo_costo(ProyectoFactory(), prov), format="json").status_code == 403
    cuerpo = {"proveedor": prov.pk, "fecha": "2026-10-01", "aplicaciones": [{"costo": costo.pk, "valor": "1"}]}
    assert api_contabilidad.post(PAGOS, cuerpo, format="json").status_code == 403


def test_anular_es_solo_del_administrador(api_operacion, api_admin):
    prov = ProveedorFactory()
    costo = CostoFactory(proveedor=prov, valor=1000)
    cuerpo = {"proveedor": prov.pk, "fecha": "2026-10-01", "aplicaciones": [{"costo": costo.pk, "valor": "1000"}]}
    pago = api_operacion.post(PAGOS, cuerpo, format="json").json()

    assert api_operacion.post(f"{PAGOS}{pago['id']}/anular/").status_code == 403
    assert api_operacion.post(f"{COSTOS}{costo.pk}/anular/").status_code == 403
    r = api_admin.post(f"{COSTOS}{costo.pk}/anular/")
    assert r.status_code == 400  # tiene un pago: primero se anula el pago
    assert api_admin.post(f"{PAGOS}{pago['id']}/anular/").json()["activo"] is False
    r = api_admin.post(f"{COSTOS}{costo.pk}/anular/")
    assert r.status_code == 200
    assert r.json()["activo"] is False and r.json()["saldo"] == "1000.00"


def test_sin_sesion_no_hay_acceso(api):
    assert api.get(COSTOS).status_code == 403
    assert api.get(PAGOS).status_code == 403


def test_valor_negativo_rechazado(api_operacion):
    r = api_operacion.post(COSTOS, nuevo_costo(ProyectoFactory(), ProveedorFactory(), valor="-1"), format="json")
    assert r.status_code == 400
    assert "valor" in r.json()
