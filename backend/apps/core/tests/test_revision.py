"""B-8: marcas "por revisar" genéricas (D-16). Datos inventados."""

import pytest
from django.contrib.contenttypes.models import ContentType
from django.db import IntegrityError, transaction

from apps.core import revision
from apps.core.models import MarcaRevision
from apps.core.permissions import ROL_ADMINISTRADOR
from apps.terceros.models import Cliente
from apps.terceros.tests.factories import ClienteFactory

pytestmark = pytest.mark.django_db


def test_marcar_no_duplica_una_marca_pendiente_con_el_mismo_motivo():
    cliente = ClienteFactory()
    a = revision.marcar(cliente, "dato_incompleto", detalle="Sin NIT", origen="libro|hoja|7")
    b = revision.marcar(cliente, "dato_incompleto", detalle="Otro texto")
    assert a.pk == b.pk
    assert b.detalle == "Sin NIT"
    revision.marcar(cliente, "diferencia_no_explicada")
    assert revision.pendientes(cliente).count() == 2


def test_la_base_impide_dos_marcas_pendientes_iguales():
    cliente = ClienteFactory()
    revision.marcar(cliente, "dato_incompleto")
    with pytest.raises(IntegrityError), transaction.atomic():
        MarcaRevision.objects.create(
            content_type=ContentType.objects.get_for_model(Cliente), object_id=cliente.pk, motivo="dato_incompleto"
        )


def test_resolver_exige_decision_y_deja_historial(crear_usuario):
    usuario = crear_usuario("revisa", ROL_ADMINISTRADOR)
    cliente = ClienteFactory()
    marca = revision.marcar(cliente, "dato_incompleto")
    with pytest.raises(revision.ErrorRevision, match="qué se decidió"):
        revision.resolver(marca, usuario=usuario, resolucion="  ")
    marca = revision.resolver(marca, usuario=usuario, resolucion="Johan dio el NIT")
    assert marca.resuelta and marca.resuelta_por == usuario and marca.resuelta_en is not None
    assert revision.pendientes(cliente).count() == 0
    with pytest.raises(revision.ErrorRevision, match="ya estaba resuelta"):
        revision.resolver(marca, usuario=usuario, resolucion="otra vez")
    # Resuelta, el mismo motivo puede volver a marcarse (queda una nueva; la anterior se conserva).
    nueva = revision.marcar(cliente, "dato_incompleto")
    assert nueva.pk != marca.pk
    assert MarcaRevision.objects.filter(object_id=cliente.pk).count() == 2


def test_resuelta_sin_fecha_no_se_puede_guardar():
    cliente = ClienteFactory()
    marca = revision.marcar(cliente, "dato_incompleto")
    marca.resuelta = True
    with pytest.raises(IntegrityError), transaction.atomic():
        marca.save()


@pytest.mark.parametrize("motivo", ["", "Con Mayusculas", "a", "con espacio"])
def test_motivo_invalido(motivo):
    with pytest.raises(revision.ErrorRevision):
        revision.marcar(ClienteFactory(), motivo)


def test_anotar_marca_solo_cuenta_pendientes_del_motivo():
    a, b, c = ClienteFactory(), ClienteFactory(), ClienteFactory()
    revision.marcar(a, revision.PAGADO_SIN_EGRESO)
    revision.marcar(b, "dato_incompleto")
    resuelta = revision.marcar(c, revision.PAGADO_SIN_EGRESO)
    revision.resolver(resuelta, usuario=None, resolucion="Se encontró el egreso")
    filas = revision.anotar_marca(Cliente.objects.filter(pk__in=[a.pk, b.pk, c.pk]), revision.PAGADO_SIN_EGRESO, "x")
    assert {f.pk: f.x for f in filas} == {a.pk: True, b.pk: False, c.pk: False}
