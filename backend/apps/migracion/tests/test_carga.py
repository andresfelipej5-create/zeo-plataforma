"""Carga controlada: ensayo, compuertas, definitivo, idempotencia y reversión."""

import datetime
from decimal import Decimal

import pytest

from apps.core.models import MarcaRevision
from apps.core.revision import PAGADO_SIN_EGRESO, pendientes
from apps.costos.models import CostoProyecto, PagoProveedor
from apps.facturacion.models import DocumentoCobro
from apps.migracion import carga
from apps.migracion.carga import ErrorCarga, aprobar_ensayo, cargar_definitivo, compuertas, ensayar, revertir
from apps.migracion.decisiones import registrar_decision
from apps.migracion.models import Lote, VinculoCarga
from apps.migracion.reportes import escribir_reporte
from apps.migracion.transformacion import transformar
from apps.proyectos.models import Proyecto
from apps.recaudos.models import Recaudo
from apps.terceros.models import Cliente, Proveedor

from .conftest import CORTE

pytestmark = pytest.mark.django_db
TODAS = set(range(1, 8))


def cargar(lote, admin):
    resultado = ensayar(lote, TODAS)
    assert resultado["fallas"] == [], resultado["fallas"]
    lote.refresh_from_db()
    aprobar_ensayo(lote, admin)
    return cargar_definitivo(lote, TODAS, admin)


def test_ensayo_no_deja_nada_y_reporta(lote_listo):
    resultado = ensayar(lote_listo, TODAS)
    assert resultado["fallas"] == []
    assert resultado["conteos"]["CLIENTE"] == {"creado": 5}
    assert resultado["conteos"]["PROYECTO"] == {"creado": 8}
    assert resultado["conteos"]["DOCUMENTO"] == {"creado": 4}
    assert resultado["conteos"]["COSTO"] == {"creado": 4}
    assert resultado["conteos"]["RECAUDO"] == {"creado": 3}
    assert resultado["conteos"]["PAGO_PROVEEDOR"] == {"creado": 1}
    assert all(Decimal(c["residual"]) == 0 for c in resultado["cuadres"].values())
    # Nada quedó en la plataforma.
    assert not Cliente.objects.exists() and not Proyecto.objects.exists() and not VinculoCarga.objects.exists()
    lote_listo.refresh_from_db()
    assert lote_listo.ensayo_ok and lote_listo.estado == Lote.Estado.VALIDADO


def test_definitivo_exige_ensayo_aprobacion_y_permiso(lote_listo, admin, crear_usuario, sin_respaldo):
    assert "No hay un ensayo correcto de este lote (compuerta 1)." in compuertas(lote_listo, TODAS, admin)
    ensayar(lote_listo, TODAS)
    lote_listo.refresh_from_db()
    assert "El ensayo no está aprobado (etl_aprobar)." in compuertas(lote_listo, TODAS, admin)
    operario = crear_usuario("operario", "Operación")
    with pytest.raises(ErrorCarga, match="Solo un administrador"):
        aprobar_ensayo(lote_listo, operario)
    aprobar_ensayo(lote_listo, admin)
    assert compuertas(lote_listo, TODAS, operario)[0].startswith("El usuario no tiene permiso")
    assert "El ensayo se hizo con otras fases" in " ".join(compuertas(lote_listo, {1, 2}, admin))
    with pytest.raises(ErrorCarga):
        cargar_definitivo(lote_listo, TODAS, operario)
    assert sin_respaldo == [] and not Proyecto.objects.exists()


def test_un_cambio_de_decision_despues_del_ensayo_obliga_a_repetirlo(lote_listo, admin, sin_respaldo):
    ensayar(lote_listo, TODAS)
    lote_listo.refresh_from_db()
    aprobar_ensayo(lote_listo, admin)
    registrar_decision(clave="CG_ZEO|PROV|8", campo="excluir", valor=True, justificacion="prueba", usuario=admin)
    with pytest.raises(ErrorCarga, match="cambiaron después de transformar"):
        cargar_definitivo(lote_listo, TODAS, admin)


def test_carga_definitiva_con_servicios_marcas_y_respaldo(lote_listo, admin, sin_respaldo):
    resultado = cargar(lote_listo, admin)
    assert sin_respaldo == [lote_listo.pk] and resultado["respaldo"] == "respaldo-de-prueba"
    lote_listo.refresh_from_db()
    assert lote_listo.estado == Lote.Estado.CARGADO

    alfa = Cliente.objects.get(nombre="CLIENTE ALFA")
    assert alfa.origen_importacion == "TERCERO|CLIENTE|CLIENTE ALFA" and alfa.creado_por.username == "migracion"
    p = Proyecto.objects.get(origen_importacion="CG_ZEO|2026 GENERAL|5")
    assert p.estado == Proyecto.Estado.REALIZADO and p.referencia == "MARCA DOS"
    assert sorted(p.programacion.values_list("fecha", flat=True)) == [
        datetime.date(2026, 1, 8),
        datetime.date(2026, 1, 9),
    ]
    zeo103 = DocumentoCobro.objects.get(numero="ZEO103")
    assert zeo103.reparto.count() == 2 and zeo103.total == Decimal("952000.00")
    assert DocumentoCobro.objects.filter(numero="CC001").count() == 2  # B-2 con confirmación

    pago = Recaudo.objects.get(origen_importacion="CG_ZEO|INGRESOS MES|4")
    aplicacion = pago.aplicaciones.get()
    assert (aplicacion.retencion_fuente, aplicacion.retencion_ica) == (Decimal("40000.00"), Decimal("9660.00"))
    jb = Recaudo.objects.get(origen_importacion="CG_JB|2026 GENERAL|4|RECAUDO")
    assert jb.cuenta is None and [m.motivo for m in pendientes(jb)] == ["cuenta_desconocida"]

    sin_egreso = CostoProyecto.objects.get(origen_importacion="CG_ZEO|PROV|6")
    assert [m.motivo for m in pendientes(sin_egreso)] == [PAGADO_SIN_EGRESO]
    sin_trabajo = CostoProyecto.objects.get(origen_importacion="CG_ZEO|PROV|8")
    assert sin_trabajo.proyecto is None and sin_trabajo.empresa.codigo == "ZEO"
    proveedor = PagoProveedor.objects.get()
    assert proveedor.valor == Decimal("475170.00") and proveedor.aplicaciones.count() == 2
    assert Proveedor.objects.count() == 3


def test_volver_a_cargar_no_duplica(lote_listo, admin, sin_respaldo):
    cargar(lote_listo, admin)
    proyectos = Proyecto.objects.count()
    lote2 = transformar(fecha_corte=CORTE)
    resultado = ensayar(lote2, TODAS)
    assert resultado["fallas"] == []
    assert all(set(c) == {"ya_existia"} for c in resultado["conteos"].values()), resultado["conteos"]
    assert Proyecto.objects.count() == proyectos


def test_lo_que_cambio_en_el_excel_no_se_sobrescribe(lote_listo, admin, sin_respaldo):
    cargar(lote_listo, admin)
    registrar_decision(
        clave="CG_ZEO|2026 GENERAL|7", campo="valor_neto", valor="250000", justificacion="corrección", usuario=admin
    )
    lote2 = transformar(fecha_corte=CORTE)
    resultado = ensayar(lote2, TODAS)
    assert resultado["conflictos"] == ["PROYECTO CG_ZEO|2026 GENERAL|7"]
    assert Proyecto.objects.get(origen_importacion="CG_ZEO|2026 GENERAL|7").valor_neto == Decimal("200000.00")


def test_revertir_borra_solo_lo_del_lote(lote_listo, admin, sin_respaldo):
    cargar(lote_listo, admin)
    resultado = revertir(lote_listo, admin)
    assert resultado["borrados"] == 5 + 3 + 8 + 4 + 4 + 3 + 1  # todo lo que creó el lote
    assert not Cliente.objects.exists() and not Proyecto.objects.exists() and not DocumentoCobro.objects.exists()
    assert not MarcaRevision.objects.exists()
    lote_listo.refresh_from_db()
    assert lote_listo.estado == Lote.Estado.REVERTIDO
    assert not VinculoCarga.objects.filter(revertido=False).exists()
    # Se puede volver a transformar y cargar: el resultado es el mismo (idempotencia).
    lote2 = transformar(fecha_corte=CORTE)
    assert ensayar(lote2, TODAS)["conteos"]["PROYECTO"] == {"creado": 8}


def test_revertir_se_detiene_si_alguien_modifico(lote_listo, admin, sin_respaldo):
    cargar(lote_listo, admin)
    p = Proyecto.objects.get(origen_importacion="CG_ZEO|2026 GENERAL|7")
    p.notas, p.actualizado_por = "editado a mano", admin
    p.save()
    with pytest.raises(ErrorCarga, match="lo modificó otra persona"):
        revertir(lote_listo, admin)
    assert Proyecto.objects.filter(pk=p.pk).exists()


def test_falla_de_un_servicio_revierte_todo(lote_listo, admin, monkeypatch, sin_respaldo):
    def falla(self, reg):
        raise ValueError("regla de negocio")

    monkeypatch.setattr(carga.Cargador, "_pago_proveedor", falla)
    resultado = ensayar(lote_listo, TODAS)
    assert "PAGO_PROVEEDOR" in resultado["rechazado"] and not Proyecto.objects.exists()
    lote_listo.refresh_from_db()
    assert not lote_listo.ensayo_ok


def test_fases_parciales(lote_listo):
    resultado = ensayar(lote_listo, {1, 2})
    assert set(resultado["conteos"]) == {"CLIENTE", "PROVEEDOR"} and resultado["fallas"] == []
    assert carga.fases("1-3,5") == {1, 2, 3, 5}


def test_reporte(lote_listo):
    ensayar(lote_listo, TODAS)
    lote_listo.refresh_from_db()
    ruta = escribir_reporte(lote_listo)
    from pathlib import Path

    carpeta = Path(ruta)
    for nombre in (
        "resumen.md",
        "bloqueados.csv",
        "revisar.csv",
        "sin_destino.csv",
        "homologaciones.csv",
        "conciliacion.csv",
    ):
        assert (carpeta / nombre).is_file(), nombre
    resumen = (carpeta / "resumen.md").read_text(encoding="utf-8")
    assert "C-01" in resumen and "ENSAYO" in resumen
