"""Reglas de negocio del recaudo (E6-1): registrar el dinero que entra de un cliente y aplicarlo a sus documentos.

- Un recaudo es de un cliente y de una empresa; puede cubrir varios documentos (p. ej. ZEO89, 90, 91, 92).
- Por documento: dinero aplicado + retenciones que el cliente descontó + otras deducciones. Nada pasa el saldo.
- El valor recibido lo calcula el sistema: Σ dinero aplicado (RF-04). Las retenciones no son dinero recibido.
- Nada se borra: un recaudo mal registrado se anula (Administrador) y los saldos vuelven (como en costos, T-38).
- Medio (B-3, D-12): banco (con cuenta), efectivo o canje. Un trabajo cobrado sin factura recibe la aplicación
  directo, sin documento (T-48): solo si no tiene documentos vigentes, solo dinero (sin retenciones) y sin pasar su
  valor neto.
"""

import datetime
from decimal import Decimal

from django.db import transaction

from apps.core.formato import pesos
from apps.facturacion import services as facturacion
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.models import Proyecto

from .models import Recaudo, RecaudoAplicacion
from .selectors import cobrado_directo_de, cubierto_de

CERO = Decimal("0.00")
CAMPOS = ("valor_aplicado", "retencion_fuente", "retencion_ica", "otras_deducciones")
RETENCIONES = ("retencion_fuente", "retencion_ica", "otras_deducciones")


class ErrorRecaudo(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


def _validar_documentos(aplicaciones: list[dict], cliente) -> set[int]:
    """Bloquea los documentos (para que dos pagos al mismo tiempo no pasen el saldo) y revisa cada aplicación."""
    ids = [a["documento"].pk for a in aplicaciones]
    documentos = {
        d.pk: d for d in DocumentoCobro.objects.select_for_update().filter(pk__in=ids).select_related("proyecto")
    }
    for a in aplicaciones:
        doc = documentos[a["documento"].pk]
        if doc.proyecto.cliente_id != cliente.pk:
            raise ErrorRecaudo(f"El documento {doc.numero} es de otro cliente.")
        if doc.estado != DocumentoCobro.Estado.EMITIDO:
            raise ErrorRecaudo(f"El documento {doc.numero} está anulado.")
        saldo = doc.total - cubierto_de(doc)["total"]
        cubre = sum((a.get(c, CERO) for c in CAMPOS), CERO)
        if cubre > saldo:
            raise ErrorRecaudo(
                f"A {doc.numero} le quedan {pesos(saldo)} por pagar; lo escrito suma {pesos(cubre)} "
                "(dinero + retenciones). Revise los valores."
            )
    return {d.empresa_id for d in documentos.values()}


def _validar_trabajos(aplicaciones: list[dict], cliente) -> set[int]:
    """Cobros sin documento (B-3, T-48). El trabajo se bloquea para que dos cobros no pasen su valor neto."""
    ids = [a["proyecto"].pk for a in aplicaciones]
    trabajos = {p.pk: p for p in Proyecto.objects.select_for_update().filter(pk__in=ids)}
    con_documento = set(
        DocumentoCobro.objects.filter(estado=DocumentoCobro.Estado.EMITIDO, reparto__proyecto_id__in=ids).values_list(
            "reparto__proyecto_id", flat=True
        )
    )
    for a in aplicaciones:
        trabajo = trabajos[a["proyecto"].pk]
        nombre = trabajo.referencia or trabajo.descripcion or f"#{trabajo.pk}"
        if trabajo.cliente_id != cliente.pk:
            raise ErrorRecaudo(f"El trabajo «{nombre}» es de otro cliente.")
        if trabajo.estado == Proyecto.Estado.CANCELADO:
            raise ErrorRecaudo(f"El trabajo «{nombre}» está cancelado.")
        if trabajo.pk in con_documento:
            raise ErrorRecaudo(
                f"El trabajo «{nombre}» tiene factura o cuenta de cobro: aplique el pago a ese documento."
            )
        if any(a.get(c, CERO) for c in RETENCIONES):
            raise ErrorRecaudo(f"Un cobro sin documento no lleva retenciones («{nombre}»): escriba solo el valor.")
        saldo = trabajo.valor_neto - cobrado_directo_de(trabajo)
        if a.get("valor_aplicado", CERO) > saldo:
            raise ErrorRecaudo(
                f"Al trabajo «{nombre}» le quedan {pesos(saldo)} por cobrar; no se le pueden aplicar "
                f"{pesos(a.get('valor_aplicado', CERO))}."
            )
    return {p.empresa_id for p in trabajos.values()}


@transaction.atomic
def registrar_recaudo(
    *,
    cliente,
    fecha: datetime.date,
    aplicaciones: list[dict],
    usuario,
    cuenta=None,
    medio: str = Recaudo.Medio.BANCO,
    referencia: str = "",
    notas: str = "",
    origen_importacion: str = "",
    exigir_cuenta: bool = True,
) -> Recaudo:
    """Registra un pago de un cliente. Cada aplicación trae `documento` **o** `proyecto` (cobro sin documento).

    `exigir_cuenta=False` solo lo usa la migración: hay ingresos al banco sin cuenta en el Excel (B-3); quedan
    marcados por revisar. La API no lo expone.
    """
    if not aplicaciones:
        raise ErrorRecaudo("Elija al menos una factura, cuenta de cobro o trabajo.")
    if medio not in Recaudo.Medio.values:
        raise ErrorRecaudo("Elija cómo se recibió el pago: banco, efectivo o canje.")
    if medio == Recaudo.Medio.BANCO and cuenta is None and exigir_cuenta:
        raise ErrorRecaudo("Elija la cuenta a la que entró el pago.")
    if cuenta is not None and not cuenta.activo:
        raise ErrorRecaudo("Esa cuenta está desactivada.")
    a_documentos, a_trabajos, vistos = [], [], set()
    for a in aplicaciones:
        documento, trabajo = a.get("documento"), a.get("proyecto")
        if (documento is None) == (trabajo is None):
            raise ErrorRecaudo("Cada parte del pago va a un documento o a un trabajo sin documento (uno de los dos).")
        clave = ("documento", documento.pk) if documento else ("proyecto", trabajo.pk)
        if clave in vistos:
            raise ErrorRecaudo("Cada documento o trabajo va una sola vez en el pago.")
        vistos.add(clave)
        if sum((a.get(c, CERO) for c in CAMPOS), CERO) <= 0:
            nombre = documento.numero if documento else (trabajo.referencia or trabajo.descripcion)
            raise ErrorRecaudo(f"Escriba cuánto se pagó de {nombre}.")
        (a_documentos if documento else a_trabajos).append(a)

    empresas = _validar_documentos(a_documentos, cliente) if a_documentos else set()
    if a_trabajos:
        empresas |= _validar_trabajos(a_trabajos, cliente)
    if len(empresas) > 1:
        raise ErrorRecaudo("Un pago entra a una sola empresa: registre aparte lo de ZËO y lo de JB.")

    valor = sum((a.get("valor_aplicado", CERO) for a in aplicaciones), CERO)
    if valor <= 0:
        raise ErrorRecaudo("Un pago debe traer dinero: si solo hay retenciones, escríbalas junto con el pago.")
    recaudo = Recaudo.objects.create(
        empresa_id=empresas.pop(),
        cliente=cliente,
        fecha=fecha,
        valor_recibido=valor,
        medio=medio,
        cuenta=cuenta,
        referencia=referencia,
        notas=notas,
        origen_importacion=origen_importacion,
        creado_por=usuario,
        actualizado_por=usuario,
    )
    RecaudoAplicacion.objects.bulk_create(
        RecaudoAplicacion(
            recaudo=recaudo,
            documento_id=a["documento"].pk if a.get("documento") else None,
            proyecto_id=a["proyecto"].pk if a.get("proyecto") else None,
            creado_por=usuario,
            actualizado_por=usuario,
            **{c: a.get(c, CERO) for c in CAMPOS},
        )
        for a in aplicaciones
    )
    return recaudo


@transaction.atomic
def anular_recaudo(recaudo: Recaudo, usuario) -> Recaudo:
    recaudo = Recaudo.objects.select_for_update().get(pk=recaudo.pk)
    if not recaudo.activo:
        raise ErrorRecaudo("Este pago ya estaba anulado.")
    recaudo.activo = False
    recaudo.actualizado_por = usuario
    recaudo.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    return recaudo


def anular_documento(
    documento: DocumentoCobro, usuario, reemplazado_por: DocumentoCobro | None = None
) -> DocumentoCobro:
    """Anula una factura o cuenta de cobro solo si no tiene pagos vigentes (recaudos sabe si los hay).
    `reemplazado_por`: el documento que la reemplaza, si lo hay (B-7)."""
    tiene_pagos = documento.aplicaciones.filter(recaudo__activo=True).exists()
    try:
        return facturacion.anular_documento(
            documento, usuario, tiene_pagos=tiene_pagos, reemplazado_por=reemplazado_por
        )
    except facturacion.ErrorFacturacion as error:
        raise ErrorRecaudo(str(error)) from error
