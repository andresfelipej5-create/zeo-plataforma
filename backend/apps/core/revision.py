"""Marcas "por revisar" (D-16, B-8): cualquier registro puede quedar marcado con un motivo hasta que alguien lo
revise. Las usa la migración (datos del Excel con inconsistencias) y las leen costos y reportes (B-9).

Una marca no se borra: se resuelve, con quién, cuándo y qué se decidió.
"""

import re

from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.db.models import Exists, OuterRef
from django.utils import timezone

from .models import MarcaRevision

# Motivo de B-9: el Excel da el costo por pagado (fecha de pago en PROV) pero no hay un egreso que lo pruebe.
# Esos costos salen aparte en "por pagar" como "por confirmar" hasta que Johan los resuelva.
PAGADO_SIN_EGRESO = "pagado_segun_excel_sin_egreso"

MOTIVOS = {
    PAGADO_SIN_EGRESO: "El Excel lo da por pagado, pero no hay un egreso que lo pruebe",
    "diferencia_no_explicada": "Lo recibido no cuadra con lo facturado y la diferencia no se explica con retenciones",
    "dato_incompleto": "Le falta un dato en el Excel",
}

_CODIGO = re.compile(r"[a-z][a-z0-9_]{2,59}")


class ErrorRevision(Exception):
    """Regla incumplida. El mensaje se muestra tal cual a la persona."""


def etiqueta(motivo: str) -> str:
    return MOTIVOS.get(motivo, motivo.replace("_", " ").capitalize())


@transaction.atomic
def marcar(objeto, motivo: str, *, usuario=None, detalle: str = "", origen: str = "") -> MarcaRevision:
    """Marca `objeto` por revisar. Si ya tiene una marca pendiente con ese motivo, la devuelve sin duplicarla."""
    if not _CODIGO.fullmatch(motivo or ""):
        raise ErrorRevision("El motivo debe ser un código en minúsculas con guiones bajos.")
    if objeto.pk is None:
        raise ErrorRevision("Solo se marcan registros ya guardados.")
    marca, _ = MarcaRevision.objects.get_or_create(
        content_type=ContentType.objects.get_for_model(objeto),
        object_id=objeto.pk,
        motivo=motivo,
        resuelta=False,
        defaults={"detalle": detalle, "origen": origen, "creado_por": usuario, "actualizado_por": usuario},
    )
    return marca


@transaction.atomic
def resolver(marca: MarcaRevision, *, usuario, resolucion: str) -> MarcaRevision:
    """Da por revisada una marca. Hay que decir qué se decidió (queda en el historial)."""
    marca = MarcaRevision.objects.select_for_update().get(pk=marca.pk)
    if marca.resuelta:
        raise ErrorRevision("Esta revisión ya estaba resuelta.")
    if not (resolucion or "").strip():
        raise ErrorRevision("Escriba qué se decidió al revisarlo.")
    marca.resuelta = True
    marca.resuelta_por = usuario
    marca.resuelta_en = timezone.now()
    marca.resolucion = resolucion.strip()
    marca.actualizado_por = usuario
    marca.save(
        update_fields=["resuelta", "resuelta_por", "resuelta_en", "resolucion", "actualizado_por", "actualizado_en"]
    )
    return marca


def pendientes(objeto):
    """Marcas sin resolver de un registro."""
    return MarcaRevision.objects.filter(
        content_type=ContentType.objects.get_for_model(objeto), object_id=objeto.pk, resuelta=False
    )


def anotar_marca(queryset, motivo: str, nombre: str):
    """Anota en cada registro `nombre` = True si tiene una marca pendiente con `motivo` (una sola consulta)."""
    marcas = MarcaRevision.objects.filter(
        content_type=ContentType.objects.get_for_model(queryset.model),
        object_id=OuterRef("pk"),
        motivo=motivo,
        resuelta=False,
    )
    return queryset.annotate(**{nombre: Exists(marcas)})
