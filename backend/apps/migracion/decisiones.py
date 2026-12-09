"""Decisiones y homologaciones que registra una persona (precedencia 1 de las reglas)."""

from django.db import transaction
from django.utils import timezone

from .models import Decision, Homologacion

CAMPOS_ESPECIALES = {"excluir", "sin_destino", "motivos_resueltos"}


class ErrorDecision(Exception):
    """La decisión no se puede registrar. El mensaje se muestra tal cual."""


@transaction.atomic
def registrar_decision(*, clave: str, campo: str, valor, justificacion: str, usuario) -> Decision:
    """Registra una decisión. La anterior para la misma clave y campo deja de estar vigente (no se borra)."""
    if not (clave or "").strip() or not (campo or "").strip():
        raise ErrorDecision("Indique la clave natural y el campo.")
    if not (justificacion or "").strip():
        raise ErrorDecision("Escriba la justificación (cite la pregunta P-xx o la decisión D-xx).")
    if campo == "motivos_resueltos" and not isinstance(valor, list):
        raise ErrorDecision("motivos_resueltos debe ser una lista de motivos.")
    Decision.objects.filter(clave_natural=clave, campo=campo, vigente=True).update(
        vigente=False, actualizado_por=usuario, actualizado_en=timezone.now()
    )
    return Decision.objects.create(
        clave_natural=clave,
        campo=campo,
        valor=valor,
        justificacion=justificacion.strip(),
        creado_por=usuario,
        actualizado_por=usuario,
    )


@transaction.atomic
def resolver_homologacion(
    homologacion: Homologacion,
    *,
    usuario,
    aprobar: bool,
    destino: str | None = None,
    referencia: str | None = None,
    destino_id: int | None = None,
) -> Homologacion:
    """Aprueba (con el destino propuesto o uno corregido) o rechaza un texto de cliente o proveedor."""
    h = Homologacion.objects.select_for_update().get(pk=homologacion.pk)
    if destino is not None:
        if not destino.strip():
            raise ErrorDecision("El nombre del tercero no puede quedar vacío.")
        h.destino_nombre = " ".join(destino.split())[:150]
    if referencia is not None:
        h.referencia = " ".join(referencia.split())[:150]
    if destino_id is not None:
        h.destino_id = destino_id
    if aprobar:
        h.estado, h.aprobado_por, h.aprobado_en = Homologacion.Estado.APROBADA, usuario, timezone.now()
    else:
        h.estado, h.aprobado_por, h.aprobado_en = Homologacion.Estado.RECHAZADA, None, None
    h.actualizado_por = usuario
    h.save()
    return h
