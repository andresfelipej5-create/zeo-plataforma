"""Reglas de escritura del control tributario (todas en una transacción; nada se borra: se anula).

Reservas: el saldo es entradas − salidas de movimientos vigentes (no se guarda). Una salida nunca deja la reserva en
negativo. Las entradas «apartado» son una anotación; solo una «transferencia» (con referencia) dice que el dinero se
movió a la cuenta de la reserva.
"""

import datetime
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction

from apps.core.formato import pesos
from apps.egresos.models import Egreso
from apps.recaudos.models import RecaudoAplicacion

from . import obligaciones
from .calculos import CERO
from .models import (
    AlertaRevisada,
    AsignacionIvaRecaudo,
    MovimientoReserva,
    ObligacionTributaria,
    PagoObligacion,
    PerfilTributario,
    ReglaTributaria,
    ReservaTributaria,
    RevisionIvaCompra,
    VerificacionRetencion,
)

CAMPOS_PERFIL = (
    "regimen", "gran_contribuyente", "periodicidad_iva", "agente_retenedor", "autorretenedor", "responsable_ica",
    "municipio_ica", "actividad_economica", "periodicidad_ica", "agente_reteica", "responsable_inc",
    "responsabilidades_rut", "fecha_rut", "campos_por_validar", "notas",
)  # fmt: skip


def _auditar(objeto, usuario, nuevo=False):
    if nuevo:
        objeto.creado_por = usuario
    objeto.actualizado_por = usuario


# --- Perfil ---------------------------------------------------------------------------------------------------------


@transaction.atomic
def guardar_perfil(empresa, datos: dict, usuario) -> PerfilTributario:
    perfil, nuevo = PerfilTributario.objects.select_for_update().get_or_create(
        empresa=empresa, defaults={"creado_por": usuario, "actualizado_por": usuario}
    )
    for campo in CAMPOS_PERFIL:
        if campo in datos:
            setattr(perfil, campo, datos[campo])
    validos = set(CAMPOS_PERFIL)
    perfil.campos_por_validar = [c for c in (perfil.campos_por_validar or []) if c in validos]
    if not perfil.responsable_ica:
        perfil.periodicidad_ica = ""
    _auditar(perfil, usuario)
    perfil.full_clean()
    perfil.save()
    # El NIT y el DV son de la empresa (los usa todo); se completan aquí solo si llegan.
    cambios = []
    for campo in ("numero_documento", "digito_verificacion"):
        if campo in datos and datos[campo] != getattr(empresa, campo):
            setattr(empresa, campo, datos[campo])
            cambios.append(campo)
    if cambios:
        empresa.actualizado_por = usuario
        empresa.full_clean()
        empresa.save(update_fields=[*cambios, "actualizado_por", "actualizado_en"])
    return perfil


@transaction.atomic
def registrar_tarifa_ica(empresa, *, tarifa_por_mil: Decimal, vigente_desde: datetime.date, fuente: str, usuario):
    """La tarifa de ICA que dio el contador entra al motor de reglas como regla nueva (nunca se edita la anterior)."""
    from .obligaciones import jurisdiccion
    from .perfil import perfil_de

    perfil = perfil_de(empresa)
    if not perfil.municipio_ica or not perfil.actividad_economica:
        raise ValidationError("Primero indique el municipio y la actividad económica (CIIU) en el perfil.")
    if tarifa_por_mil <= 0 or tarifa_por_mil >= 100:
        raise ValidationError({"tarifa_por_mil": "Escribe la tarifa en «por mil», por ejemplo 9.66."})
    juris = jurisdiccion(perfil.municipio_ica)
    anteriores = ReglaTributaria.objects.filter(
        codigo="ICA_TARIFA", concepto=perfil.actividad_economica, jurisdiccion__iexact=juris
    )
    version = max([r.version for r in anteriores.filter(vigente_desde=vigente_desde)] or [0]) + 1
    regla = ReglaTributaria(
        codigo="ICA_TARIFA",
        nombre=f"Tarifa de ICA {perfil.municipio_ica} actividad {perfil.actividad_economica}",
        impuesto="ICA",
        concepto=perfil.actividad_economica,
        jurisdiccion=juris,
        unidad=ReglaTributaria.Unidad.PORCENTAJE,
        valor=(tarifa_por_mil / Decimal(1000)).quantize(Decimal("0.000001")),
        vigente_desde=vigente_desde,
        fuente_normativa=fuente.strip() or "Informada por el contador",
        estado="POR_VALIDAR",
        version=version,
        fecha_revision=datetime.date.today(),
        creado_por=usuario,
        actualizado_por=usuario,
    )
    regla.full_clean()
    regla.save()
    return regla


# --- Obligaciones ---------------------------------------------------------------------------------------------------


@transaction.atomic
def crear_obligacion_manual(empresa, datos: dict, usuario) -> ObligacionTributaria:
    o = ObligacionTributaria(
        empresa=empresa,
        impuesto=datos["impuesto"],
        periodicidad=datos["periodicidad"],
        periodo_inicio=datos["periodo_inicio"],
        periodo_fin=datos["periodo_fin"],
        cuota=datos.get("cuota") or 1,
        nombre=(datos.get("nombre") or "").strip(),
        fecha_vencimiento=datos.get("fecha_vencimiento"),
        origen=ObligacionTributaria.Origen.MANUAL,
        valor_declarado=datos.get("valor_declarado"),
        notas=datos.get("notas", ""),
    )
    if not o.nombre:
        o.nombre = f"{obligaciones.NOMBRES.get(o.impuesto, o.impuesto)} {o.periodo_inicio:%m/%Y}-{o.periodo_fin:%m/%Y}"
    if ObligacionTributaria.objects.filter(
        empresa=empresa, impuesto=o.impuesto, periodo_inicio=o.periodo_inicio, periodo_fin=o.periodo_fin,
        cuota=o.cuota, activo=True,
    ).exists():  # fmt: skip
        raise ValidationError("Ya existe esa obligación para ese periodo. Ábrela y completa sus datos.")
    _auditar(o, usuario, nuevo=True)
    o.full_clean()
    o.save()
    return o


@transaction.atomic
def actualizar_obligacion(o: ObligacionTributaria, datos: dict, usuario) -> ObligacionTributaria:
    """Cambia la fecha (solo si es manual o no había fecha oficial), el ajuste y las notas."""
    o = ObligacionTributaria.objects.select_for_update().get(pk=o.pk)
    if "fecha_vencimiento" in datos:
        if o.vencimiento_oficial_id and datos["fecha_vencimiento"] != o.fecha_vencimiento:
            raise ValidationError({"fecha_vencimiento": "Esta fecha viene del calendario oficial y no se cambia."})
        o.fecha_vencimiento = datos["fecha_vencimiento"]
    for campo in ("ajuste", "nota_ajuste", "notas"):
        if campo in datos:
            setattr(o, campo, datos[campo])
    if o.ajuste and not o.nota_ajuste.strip():
        raise ValidationError({"nota_ajuste": "Explique de dónde sale el ajuste (p. ej. «saldo a favor de mar-abr»)."})
    _auditar(o, usuario)
    o.full_clean()
    o.save()
    return o


@transaction.atomic
def declarar(o: ObligacionTributaria, *, valor_declarado: Decimal, fecha_presentacion: datetime.date,
             numero_formulario: str, usuario, pago: dict | None = None) -> ObligacionTributaria:  # fmt: skip
    """Marca la obligación declarada y guarda la foto del cálculo de ese momento (historial). Si viene `pago`, lo
    registra también (lo más común: se declara y se paga el mismo día)."""
    o = ObligacionTributaria.objects.select_for_update().get(pk=o.pk)
    if not o.activo:
        raise ValidationError("La obligación está anulada.")
    if valor_declarado < 0:
        raise ValidationError({"valor_declarado": "El valor declarado no puede ser negativo."})
    estimado = obligaciones.estimar(o)
    o.estado = ObligacionTributaria.Estado.DECLARADA
    o.valor_declarado = valor_declarado
    o.fecha_presentacion = fecha_presentacion
    o.numero_formulario = numero_formulario.strip()
    o.calculo_al_declarar = _json({"fecha": datetime.date.today(), "estimado": estimado, "declarado": valor_declarado})
    _auditar(o, usuario)
    o.full_clean()
    o.save()
    if pago and pago.get("valor"):
        registrar_pago(o, usuario=usuario, **pago)
    return o


def _json(datos):
    """Foto JSON (montos y fechas como texto)."""
    if isinstance(datos, Decimal):
        return str(datos)
    if isinstance(datos, (datetime.date,)):
        return datos.isoformat()
    if isinstance(datos, dict):
        return {k: _json(v) for k, v in datos.items()}
    if isinstance(datos, (list, tuple)):
        return [_json(v) for v in datos]
    return datos


@transaction.atomic
def marcar_por_verificar(o: ObligacionTributaria, usuario) -> ObligacionTributaria:
    o.estado = ObligacionTributaria.Estado.POR_VERIFICAR
    _auditar(o, usuario)
    o.save(update_fields=["estado", "actualizado_por", "actualizado_en"])
    return o


@transaction.atomic
def registrar_pago(
    o: ObligacionTributaria,
    *,
    valor: Decimal,
    fecha: datetime.date,
    usuario,
    referencia: str = "",
    reserva: ReservaTributaria | None = None,
    egreso: Egreso | None = None,
) -> PagoObligacion:
    """Registra un pago. Si sale de una reserva, crea su movimiento (y no puede dejarla en negativo). Si ya está en
    Egresos, se enlaza ese egreso en lugar de registrar el dinero dos veces."""
    o = ObligacionTributaria.objects.select_for_update().get(pk=o.pk)
    if valor <= 0:
        raise ValidationError({"valor": "El valor del pago debe ser mayor que cero."})
    if egreso is not None:
        if egreso.empresa_id != o.empresa_id or not egreso.activo:
            raise ValidationError({"egreso": "El egreso debe ser vigente y de la misma empresa."})
        if PagoObligacion.objects.filter(egreso=egreso, activo=True).exists():
            raise ValidationError({"egreso": "Ese egreso ya está enlazado con otro pago de impuestos."})
    movimiento = None
    if reserva is not None:
        if reserva.empresa_id != o.empresa_id:
            raise ValidationError({"reserva": "La reserva debe ser de la misma empresa."})
        movimiento = registrar_movimiento(
            reserva,
            datos={
                "tipo": MovimientoReserva.Tipo.PAGO_IMPUESTO,
                "fecha": fecha,
                "valor": valor,
                "descripcion": f"Pago: {o.nombre}"[:200],
                "referencia": referencia,
            },
            usuario=usuario,
        )
    pago = PagoObligacion(
        obligacion=o, fecha=fecha, valor=valor, referencia=referencia, egreso=egreso, movimiento_reserva=movimiento
    )
    _auditar(pago, usuario, nuevo=True)
    pago.full_clean()
    pago.save()
    return pago


@transaction.atomic
def anular_pago(pago: PagoObligacion, usuario) -> PagoObligacion:
    pago = PagoObligacion.objects.select_for_update().get(pk=pago.pk)
    if not pago.activo:
        raise ValidationError("El pago ya estaba anulado.")
    pago.activo = False
    _auditar(pago, usuario)
    pago.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    if pago.movimiento_reserva_id:
        anular_movimiento(pago.movimiento_reserva, "Se anuló el pago del impuesto.", usuario)
    return pago


@transaction.atomic
def anular_obligacion(o: ObligacionTributaria, usuario) -> ObligacionTributaria:
    o = ObligacionTributaria.objects.select_for_update().get(pk=o.pk)
    if o.pagos.filter(activo=True).exists():
        raise ValidationError("La obligación tiene pagos: anúlelos primero.")
    o.activo = False
    _auditar(o, usuario)
    o.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    return o


# --- Reservas -------------------------------------------------------------------------------------------------------


def saldo_reserva(reserva: ReservaTributaria, hasta: datetime.date | None = None) -> dict:
    movs = reserva.movimientos.filter(activo=True)
    if hasta:
        movs = movs.filter(fecha__lte=hasta)
    t = {"apartado": CERO, "transferido": CERO, "retirado": CERO, "pagado": CERO}
    for m in movs:
        clave = {"APARTADO": "apartado", "TRANSFERENCIA": "transferido", "RETIRO": "retirado",
                 "PAGO_IMPUESTO": "pagado"}[m.tipo]  # fmt: skip
        t[clave] += m.valor
    t["entradas"] = t["apartado"] + t["transferido"]
    t["salidas"] = t["retirado"] + t["pagado"]
    t["saldo"] = t["entradas"] - t["salidas"]
    return t


@transaction.atomic
def crear_reserva(empresa, datos: dict, usuario) -> ReservaTributaria:
    tipo = datos["tipo"]
    if tipo != "OTRA" and ReservaTributaria.objects.filter(empresa=empresa, tipo=tipo, activo=True).exists():
        raise ValidationError({"tipo": "Ya hay una reserva de este tipo: use esa para no contar el dinero dos veces."})
    r = ReservaTributaria(
        empresa=empresa,
        tipo=tipo,
        nombre=(datos.get("nombre") or ReservaTributaria.Tipo(tipo).label).strip(),
        cuenta=datos.get("cuenta"),
        notas=datos.get("notas", ""),
    )
    _auditar(r, usuario, nuevo=True)
    r.full_clean()
    r.save()
    return r


@transaction.atomic
def registrar_movimiento(reserva: ReservaTributaria, datos: dict, usuario) -> MovimientoReserva:
    reserva = ReservaTributaria.objects.select_for_update().get(pk=reserva.pk)
    if not reserva.activo:
        raise ValidationError("La reserva está cerrada.")
    valor = datos["valor"]
    if valor is None or valor <= 0:
        raise ValidationError({"valor": "Escribe un valor mayor que cero."})
    tipo = datos["tipo"]
    referencia = (datos.get("referencia") or "").strip()
    if tipo == MovimientoReserva.Tipo.TRANSFERENCIA and not referencia:
        raise ValidationError(
            {"referencia": "Una transferencia necesita la referencia o el número del comprobante del banco."}
        )
    if tipo not in MovimientoReserva.ENTRADAS:
        saldo = saldo_reserva(reserva)["saldo"]
        if valor > saldo:
            raise ValidationError(
                {"valor": f"La reserva solo tiene {pesos(saldo)}: no puede salir más de lo que hay apartado."}
            )
    m = MovimientoReserva(
        reserva=reserva,
        fecha=datos["fecha"],
        tipo=tipo,
        valor=valor,
        descripcion=(datos.get("descripcion") or MovimientoReserva.Tipo(tipo).label).strip()[:200],
        referencia=referencia,
    )
    _auditar(m, usuario, nuevo=True)
    m.full_clean()
    m.save()
    return m


@transaction.atomic
def anular_movimiento(m: MovimientoReserva, motivo: str, usuario) -> MovimientoReserva:
    m = MovimientoReserva.objects.select_for_update().get(pk=m.pk)
    if not m.activo:
        raise ValidationError("El movimiento ya estaba anulado.")
    if not motivo.strip():
        raise ValidationError({"motivo": "Escribe por qué se anula."})
    if m.tipo in MovimientoReserva.ENTRADAS:
        saldo = saldo_reserva(m.reserva)["saldo"]
        if saldo - m.valor < 0:
            raise ValidationError("Sin esta entrada la reserva quedaría en negativo: anule primero las salidas.")
    if hasattr(m, "pago_obligacion") and m.pago_obligacion.activo and motivo != "Se anuló el pago del impuesto.":
        raise ValidationError("Este movimiento es el pago de un impuesto: anule el pago desde la obligación.")
    m.activo = False
    m.motivo_anulacion = motivo.strip()[:200]
    _auditar(m, usuario)
    m.save(update_fields=["activo", "motivo_anulacion", "actualizado_por", "actualizado_en"])
    return m


# --- Revisiones de IVA de compras y retenciones -------------------------------------------------------------------


@transaction.atomic
def revisar_iva_compra(factura, *, estado: str, motivo: str = "", periodo_descuento=None, usuario):
    if factura.iva <= 0:
        raise ValidationError("Esta factura no tiene IVA.")
    if estado in (RevisionIvaCompra.Estado.NO_DESCONTABLE, RevisionIvaCompra.Estado.RECHAZADO) and not motivo.strip():
        raise ValidationError({"motivo": "Escribe por qué no se puede descontar."})
    if periodo_descuento:
        if periodo_descuento < factura.fecha_emision.replace(day=1):
            raise ValidationError({"periodo_descuento": "No se puede descontar antes de la fecha de la factura."})
        periodo_descuento = periodo_descuento.replace(day=1)
    rev, nuevo = RevisionIvaCompra.objects.get_or_create(
        factura=factura, defaults={"estado": estado, "creado_por": usuario, "actualizado_por": usuario}
    )
    rev.estado = estado
    rev.motivo = motivo.strip()
    rev.periodo_descuento = periodo_descuento
    _auditar(rev, usuario, nuevo)
    rev.full_clean()
    rev.save()
    return rev


@transaction.atomic
def verificar_retencion(aplicacion: RecaudoAplicacion, *, estado: str, retencion_iva: Decimal, soporte: str = "",
                        notas: str = "", usuario) -> VerificacionRetencion:  # fmt: skip
    if retencion_iva < 0 or retencion_iva > aplicacion.otras_deducciones:
        otras = pesos(aplicacion.otras_deducciones)
        raise ValidationError(
            {"retencion_iva": f"La retención de IVA sale de «otras deducciones» ({otras}): no puede ser mayor."}
        )
    v, nuevo = VerificacionRetencion.objects.get_or_create(
        aplicacion=aplicacion, defaults={"creado_por": usuario, "actualizado_por": usuario}
    )
    v.estado, v.retencion_iva, v.soporte, v.notas = estado, retencion_iva, soporte.strip(), notas.strip()
    _auditar(v, usuario, nuevo)
    v.full_clean()
    v.save()
    return v


@transaction.atomic
def elegir_reparto_iva(aplicacion: RecaudoAplicacion, modo: str, usuario) -> AsignacionIvaRecaudo:
    if aplicacion.documento_id is None or aplicacion.documento.valor_iva <= 0:
        raise ValidationError("Este pago no cubre una factura con IVA.")
    a, nuevo = AsignacionIvaRecaudo.objects.get_or_create(
        aplicacion=aplicacion, defaults={"modo": modo, "creado_por": usuario, "actualizado_por": usuario}
    )
    a.modo = modo
    _auditar(a, usuario, nuevo)
    a.full_clean()
    a.save()
    return a


@transaction.atomic
def marcar_alerta_revisada(usuario, empresa, clave: str) -> None:
    AlertaRevisada.objects.get_or_create(
        usuario=usuario, clave=clave[:160], defaults={"empresa": empresa, "creado_por": usuario}
    )
