"""Obligaciones: cuánto se estima de cada una (con su explicación), cuáles le tocan a la empresa y cuándo vencen.

Las fechas salen de `VencimientoOficial` (calendario oficial cargado con su fuente) y del NIT de la empresa. Si no hay
fecha oficial para un periodo (p. ej. el calendario del año siguiente aún no se publica), la obligación queda «sin
fecha» y se puede completar a mano: nunca se inventa una fecha.
"""

import datetime
from decimal import Decimal

from django.db import transaction

from apps.core.formato import pesos

from . import calculos, reglas
from .calculos import CERO, q
from .models import Impuesto, ObligacionTributaria, PerfilTributario, Periodicidad, VencimientoOficial
from .perfil import aplica, dos_ultimos_digitos, perfil_de, tipo_contribuyente, ultimo_digito
from .periodos import Periodo, periodo_de, periodos_entre

NOMBRES = {
    Impuesto.IVA: "IVA",
    Impuesto.RETEFUENTE: "Retención en la fuente",
    Impuesto.RENTA: "Renta",
    Impuesto.ICA: "ICA",
    Impuesto.RETEICA: "Retención de ICA",
    Impuesto.AUTORRETENCION: "Autorretención de renta",
    Impuesto.INC: "Impuesto al consumo",
    Impuesto.RST: "Régimen simple",
}

# Bogotá es el único municipio con calendario cargado (por validar). Otros municipios: obligaciones a mano.
JURISDICCIONES = {"bogota": "BOGOTA", "bogotá": "BOGOTA", "bogota d.c.": "BOGOTA", "bogotá d.c.": "BOGOTA"}


def jurisdiccion(municipio: str) -> str:
    return JURISDICCIONES.get(municipio.strip().lower(), municipio.strip().upper())


# --- Cuenta del IVA de un periodo legal ----------------------------------------------------------------------------


def cuenta_iva(empresa, periodo: Periodo, obligacion: ObligacionTributaria | None = None) -> dict:
    """IVA generado − IVA descontable validado − retenciones de IVA + ajustes = IVA estimado por pagar.

    No es una regla universal: sale «por validar» si hay compras sin revisar, retenciones sin verificar, cobros sin
    factura o datos del perfil por confirmar. Un resultado negativo es un posible saldo a favor."""
    generado = calculos.iva_generado(empresa, periodo.inicio, periodo.fin)
    descontable = calculos.iva_descontable(empresa, periodo.inicio, periodo.fin)
    recibidas = calculos.retenciones_recibidas(empresa, periodo.inicio, periodo.fin)
    recaudado = calculos.iva_recaudado(empresa, periodo.inicio, periodo.fin)
    if obligacion is None:
        obligacion = ObligacionTributaria.objects.filter(
            empresa=empresa, impuesto=Impuesto.IVA, activo=True, periodo_inicio=periodo.inicio
        ).first()
    ajuste = obligacion.ajuste if obligacion else CERO
    estimado = generado["iva"] - descontable["procedente"] - recibidas["iva"] + ajuste

    motivos = []
    if descontable["potencial"] or descontable["pendiente"]:
        motivos.append(
            f"Hay IVA de compras sin validar ({calculos.q(descontable['potencial'] + descontable['pendiente'])}): "
            "si tu contador lo valida, el IVA por pagar baja."
        )
    if recibidas["otras_sin_clasificar"]:
        motivos.append("Hay descuentos de clientes sin clasificar: alguno puede ser retención de IVA.")
    if recaudado["sin_factura"]:
        motivos.append("Hay cobros sin factura en el periodo: confirma con tu contador si causan IVA.")
    perfil = perfil_de(empresa)
    if "periodicidad_iva" in (perfil.campos_por_validar or []):
        motivos.append("La periodicidad del IVA está por confirmar con el contador.")
    regla = reglas.regla("IVA_GENERAL", periodo.inicio)

    return {
        "periodo": periodo.como_dict(),
        "generado": generado["iva"],
        "base_gravada": generado["base_gravada"],
        "descontable_validado": descontable["procedente"],
        "descontable_por_revisar": descontable["potencial"] + descontable["pendiente"],
        "retenciones_iva": recibidas["iva"],
        "ajuste": ajuste,
        "nota_ajuste": obligacion.nota_ajuste if obligacion else "",
        "estimado": estimado,
        "a_pagar": max(estimado, CERO),
        "saldo_a_favor": max(-estimado, CERO),
        "recaudado": recaudado["iva"],
        "por_validar": bool(motivos),
        "motivos": motivos,
        "componentes": [
            {
                "concepto": "IVA generado en tus ventas",
                "signo": "+",
                "valor": generado["iva"],
                "origen": f"{len([d for d in generado['documentos'] if d['iva'] > 0])} facturas con IVA del periodo",
            },
            {
                "concepto": "IVA descontable validado (compras)",
                "signo": "-",
                "valor": descontable["procedente"],
                "origen": f"{len([f for f in descontable['facturas'] if f['estado'] == 'VALIDADO'])} facturas de "
                "compra validadas",
            },
            {
                "concepto": "Retenciones de IVA que te practicaron",
                "signo": "-",
                "valor": recibidas["iva"],
                "origen": "Pagos de clientes con retención de IVA verificada",
            },
            {
                "concepto": "Ajustes",
                "signo": "+",
                "valor": ajuste,
                "origen": (
                    obligacion.nota_ajuste if obligacion and obligacion.nota_ajuste else "Sin ajustes registrados"
                ),
            },
        ],
        "reglas": [regla.explicar()] if regla else [],
    }


# --- Estimación de cada obligación ---------------------------------------------------------------------------------


def _num(valor: Decimal) -> str:
    """Tarifa legible: 0.4000 → «0,4»; 35.00 → «35» (sin ceros de sobra)."""
    texto = format(valor.normalize(), "f")
    return texto.replace(".", ",")


def _sin_estimar(motivo: str) -> dict:
    return {"valor": None, "por_validar": True, "motivo": motivo, "detalle": []}


def estimar(o: ObligacionTributaria) -> dict:
    """Valor estimado de una obligación con su explicación. `valor=None` si no hay con qué calcularlo."""
    empresa = o.empresa
    if o.impuesto == Impuesto.IVA:
        c = cuenta_iva(empresa, Periodo(o.periodo_inicio, o.periodo_fin, o.periodicidad), o)
        return {
            "valor": c["a_pagar"],
            "por_validar": c["por_validar"],
            "motivo": " ".join(c["motivos"]),
            "detalle": c["componentes"],
        }
    if o.impuesto == Impuesto.RETEFUENTE:
        r = calculos.retenciones_practicadas(empresa, o.periodo_inicio, o.periodo_fin)
        detalle = [{"concepto": "Retenciones practicadas en el mes", "signo": "+", "valor": r["fuente"],
                    "origen": f"{len(r['retenciones'])} pagos con retención"}]  # fmt: skip
        valor = r["fuente"]
        perfil = perfil_de(empresa)
        if perfil.autorretenedor:
            auto = _autorretencion(empresa, perfil, o.periodo_inicio, o.periodo_fin)
            detalle.append(auto["detalle"])
            if auto["valor"] is None:
                return {"valor": valor, "por_validar": True, "motivo": auto["motivo"], "detalle": detalle}
            valor += auto["valor"]
        return {"valor": valor, "por_validar": False, "motivo": "", "detalle": detalle}
    if o.impuesto == Impuesto.RETEICA:
        r = calculos.retenciones_practicadas(empresa, o.periodo_inicio, o.periodo_fin)
        return {
            "valor": r["ica"],
            "por_validar": True,
            "motivo": "La calidad de agente de retención de ICA está por confirmar con el contador (P-81).",
            "detalle": [
                {
                    "concepto": "Retenciones de ICA practicadas",
                    "signo": "+",
                    "valor": r["ica"],
                    "origen": "Pagos a proveedores con ReteICA",
                }
            ],  # fmt: skip
        }
    if o.impuesto == Impuesto.ICA:
        return _ica(o)
    if o.impuesto == Impuesto.RENTA:
        return _renta(o)
    return _sin_estimar("Este impuesto no se calcula en la plataforma: registra el valor que te dé tu contador.")


def _autorretencion(empresa, perfil, desde, hasta) -> dict:
    regla = reglas.regla(reglas.AUTORRETENCION_TARIFA, desde, concepto=perfil.actividad_economica)
    ventas = calculos.ingresos(empresa, desde, hasta)
    if regla is None:
        return {
            "valor": None,
            "motivo": "Falta la tarifa de autorretención de tu actividad: pídesela a tu contador.",
            "detalle": {"concepto": "Autorretención de renta", "signo": "+", "valor": None, "origen": "Sin tarifa"},
        }
    valor = q(ventas * regla.valor)
    return {
        "valor": valor,
        "motivo": "",
        "detalle": {
            "concepto": f"Autorretención ({_num(regla.valor * 100)} % de {pesos(ventas)})",
            "signo": "+",
            "valor": valor,
            "origen": regla.fuente,
        },  # fmt: skip
    }


def _ica(o: ObligacionTributaria) -> dict:
    perfil = perfil_de(o.empresa)
    regla = reglas.regla(
        reglas.ICA_TARIFA,
        o.periodo_inicio,
        concepto=perfil.actividad_economica,
        jurisdiccion=jurisdiccion(perfil.municipio_ica),
    )
    if regla is None:
        return _sin_estimar(
            "Falta la tarifa del ICA de tu actividad en tu municipio. Regístrala en «Mi perfil tributario» con lo que "
            "te diga tu contador."
        )
    base = calculos.ingresos(o.empresa, o.periodo_inicio, o.periodo_fin)
    reteica = calculos.retenciones_recibidas(o.empresa, o.periodo_inicio, o.periodo_fin)["ica"]
    impuesto = q(base * regla.valor)
    valor = max(impuesto - reteica, CERO)
    return {
        "valor": valor,
        "por_validar": True,  # base gravable de ICA (ingresos netos, exclusiones) la confirma el contador
        "motivo": "Estimado sobre las ventas registradas; el contador confirma la base exacta del ICA.",
        "detalle": [
            {
                "concepto": f"Ventas del periodo × {_num(regla.valor * 1000)} por mil",
                "signo": "+",
                "valor": impuesto,
                "origen": regla.fuente,
            },
            {
                "concepto": "Retenciones de ICA que te practicaron",
                "signo": "-",
                "valor": reteica,
                "origen": "Pagos de clientes con ReteICA",
            },
        ],  # fmt: skip
    }


def _renta(o: ObligacionTributaria) -> dict:
    empresa = o.empresa
    perfil = perfil_de(empresa)
    tipo = tipo_contribuyente(empresa, perfil)
    regla = reglas.regla(reglas.RENTA_TARIFA, o.periodo_fin, tipo_contribuyente="JURIDICA" if tipo == "GRAN" else tipo)
    if regla is None or empresa.tipo_persona != "JURIDICA":
        return _sin_estimar(
            "La renta de una persona natural depende de tablas, rentas exentas y deducciones que la plataforma no "
            "conoce: registra el valor que te dé tu contador."
            if empresa.tipo_persona != "JURIDICA"
            else "Falta la tarifa de renta vigente para este año."
        )
    ventas = calculos.ingresos(empresa, o.periodo_inicio, o.periodo_fin)
    gastos = calculos.costos_y_gastos(empresa, o.periodo_inicio, o.periodo_fin)
    utilidad = max(ventas - gastos["total"], CERO)
    impuesto = q(utilidad * regla.valor)
    cuotas = ObligacionTributaria.objects.filter(
        empresa=empresa, impuesto=Impuesto.RENTA, activo=True, periodo_inicio=o.periodo_inicio
    ).count()
    valor = q(impuesto / cuotas) if cuotas > 1 else impuesto
    return {
        "valor": valor,
        "por_validar": True,
        "motivo": "Aproximación gruesa: no incluye deducciones, rentas exentas, anticipo, descuentos ni retenciones "
        "que le practicaron. Úsala solo para reservar dinero.",
        "detalle": [
            {"concepto": "Ventas del año antes de IVA", "signo": "+", "valor": ventas, "origen": "Facturación"},
            {
                "concepto": "Costos y gastos registrados",
                "signo": "-",
                "valor": gastos["total"],
                "origen": "Costos de trabajos, compras y egresos (sin impuestos, retiros ni créditos)",
            },
            {
                "concepto": f"Impuesto estimado ({_num(regla.valor * 100)} %)",
                "signo": "=",
                "valor": impuesto,
                "origen": regla.fuente,
            },
        ]  # fmt: skip
        + (
            [{"concepto": f"Esta cuota (1 de {cuotas})", "signo": "=", "valor": valor, "origen": "Cuotas"}]
            if cuotas > 1
            else []
        ),  # fmt: skip
    }


# --- Generar las obligaciones del año desde el calendario oficial ------------------------------------------------


def _vencimiento(impuesto, periodicidad, tipo, juris, periodo_inicio, cuota, empresa) -> VencimientoOficial | None:
    candidatos = VencimientoOficial.objects.filter(
        impuesto=impuesto,
        periodicidad=periodicidad,
        jurisdiccion=juris,
        periodo_inicio=periodo_inicio,
        cuota=cuota,
        tipo_contribuyente__in=[tipo, ""],
    )
    uno, dos = ultimo_digito(empresa), dos_ultimos_digitos(empresa)
    for v in candidatos:
        if not v.digitos:
            return v
        if "-" in v.digitos and dos:
            a, b = v.digitos.split("-")
            if dos in (a, b):
                return v
        elif v.digitos == uno:
            return v
    return None


def _crear(empresa, usuario, impuesto, periodicidad, inicio, fin, cuota=1, tipo="", juris="", nombre="") -> tuple:
    vence = (
        _vencimiento(impuesto, periodicidad, tipo, juris, inicio, cuota, empresa) if empresa.numero_documento else None
    )
    existente = ObligacionTributaria.objects.filter(
        empresa=empresa, impuesto=impuesto, periodo_inicio=inicio, periodo_fin=fin, cuota=cuota, activo=True
    ).first()
    if existente:
        # Completar la fecha si antes no se conocía (p. ej. se cargó el calendario o el NIT después).
        if (
            existente.origen == ObligacionTributaria.Origen.CALENDARIO
            and vence
            and existente.vencimiento_oficial_id is None
        ):
            existente.vencimiento_oficial = vence
            existente.fecha_vencimiento = vence.fecha_limite
            existente.actualizado_por = usuario
            existente.save(
                update_fields=["vencimiento_oficial", "fecha_vencimiento", "actualizado_por", "actualizado_en"]
            )
        return existente, False
    nombre = nombre or f"{NOMBRES[impuesto]} {Periodo(inicio, fin, periodicidad).nombre.lower()}"
    o = ObligacionTributaria.objects.create(
        empresa=empresa,
        impuesto=impuesto,
        periodicidad=periodicidad,
        periodo_inicio=inicio,
        periodo_fin=fin,
        cuota=cuota,
        nombre=nombre[:120],
        fecha_vencimiento=vence.fecha_limite if vence else None,
        vencimiento_oficial=vence,
        origen=ObligacionTributaria.Origen.CALENDARIO,
        creado_por=usuario,
        actualizado_por=usuario,
    )
    return o, True


@transaction.atomic
def generar(empresa, anio: int, usuario=None) -> dict:
    """Crea (sin duplicar) las obligaciones de los periodos de `anio` que le corresponden a la empresa según su perfil.
    Idempotente: correrla dos veces no repite nada; completa fechas que antes faltaban."""
    perfil: PerfilTributario = perfil_de(empresa)
    tipo = tipo_contribuyente(empresa, perfil)
    inicio_anio, fin_anio = datetime.date(anio, 1, 1), datetime.date(anio, 12, 31)
    creadas, existentes = [], []

    def registrar(par):
        (creadas if par[1] else existentes).append(par[0])

    if aplica(empresa, Impuesto.IVA, perfil) and perfil.periodicidad_iva:
        for p in periodos_entre(inicio_anio, fin_anio, perfil.periodicidad_iva):
            registrar(_crear(empresa, usuario, Impuesto.IVA, p.periodicidad, p.inicio, p.fin))
    if perfil.agente_retenedor or perfil.autorretenedor:
        for p in periodos_entre(inicio_anio, fin_anio, Periodicidad.MENSUAL):
            registrar(_crear(empresa, usuario, Impuesto.RETEFUENTE, Periodicidad.MENSUAL, p.inicio, p.fin))
    if aplica(empresa, Impuesto.RENTA, perfil):
        # En `anio` se declara la renta del año anterior (año gravable).
        ag_inicio, ag_fin = datetime.date(anio - 1, 1, 1), datetime.date(anio - 1, 12, 31)
        if empresa.tipo_persona == "JURIDICA":
            cuotas = 3 if tipo == "GRAN" else 2
            for cuota in range(1, cuotas + 1):
                registrar(
                    _crear(
                        empresa,
                        usuario,
                        Impuesto.RENTA,
                        Periodicidad.ANUAL,
                        ag_inicio,
                        ag_fin,
                        cuota,
                        "GRAN" if tipo == "GRAN" else "JURIDICA",
                        "",
                        f"Renta año {anio - 1} — cuota {cuota} de {cuotas}",
                    )  # fmt: skip
                )
        else:
            registrar(
                _crear(
                    empresa,
                    usuario,
                    Impuesto.RENTA,
                    Periodicidad.ANUAL,
                    ag_inicio,
                    ag_fin,
                    1,
                    "NATURAL",
                    "",
                    f"Renta año {anio - 1}",
                )  # fmt: skip
            )
    if aplica(empresa, Impuesto.ICA, perfil) and perfil.periodicidad_ica and perfil.municipio_ica:
        juris = jurisdiccion(perfil.municipio_ica)
        for p in periodos_entre(inicio_anio, fin_anio, perfil.periodicidad_ica):
            registrar(_crear(empresa, usuario, Impuesto.ICA, p.periodicidad, p.inicio, p.fin, 1, "", juris,
                             f"ICA {perfil.municipio_ica} {p.nombre.lower()}"))  # fmt: skip
    if perfil.agente_reteica and perfil.municipio_ica:
        juris = jurisdiccion(perfil.municipio_ica)
        for p in periodos_entre(inicio_anio, fin_anio, Periodicidad.BIMESTRAL):
            registrar(_crear(empresa, usuario, Impuesto.RETEICA, p.periodicidad, p.inicio, p.fin, 1, "", juris))
    sin_fecha = [o for o in creadas + existentes if o.fecha_vencimiento is None]
    return {"creadas": len(creadas), "existentes": len(existentes), "sin_fecha": len(sin_fecha)}


# --- Resumen de lo pendiente -------------------------------------------------------------------------------------

RESERVA_DE = {
    Impuesto.IVA: "IVA",
    Impuesto.RETEFUENTE: "RETENCIONES",
    Impuesto.RETEICA: "RETENCIONES",
    Impuesto.AUTORRETENCION: "RETENCIONES",
    Impuesto.RENTA: "RENTA",
    Impuesto.ICA: "ICA",
}


def con_estado(obligaciones, hoy: datetime.date) -> list[dict]:
    """Cada obligación con su estimado, estado a la vista y saldo (lo que falta pagar)."""
    resultado = []
    for o in obligaciones:
        est = estimar(o)
        e = calculos.estado_obligacion(o, hoy, est["valor"])
        resultado.append(
            {
                "id": o.pk,
                "nombre": o.nombre,
                "impuesto": o.impuesto,
                "periodicidad": o.periodicidad,
                "periodo_inicio": o.periodo_inicio,
                "periodo_fin": o.periodo_fin,
                "cuota": o.cuota,
                "fecha_vencimiento": o.fecha_vencimiento,
                "origen": o.origen,
                "fuente_fecha": o.vencimiento_oficial.fuente if o.vencimiento_oficial else "",
                "fecha_por_validar": bool(o.vencimiento_oficial and o.vencimiento_oficial.estado != "VERIFICADA"),
                "estado_registrado": o.estado,
                "estado": e["estado"],
                "estimado": est["valor"],
                "estimado_por_validar": est["por_validar"],
                "motivo_estimado": est["motivo"],
                "detalle_estimado": est["detalle"],
                "valor_declarado": o.valor_declarado,
                "fecha_presentacion": o.fecha_presentacion,
                "numero_formulario": o.numero_formulario,
                "pagado": e["pagado"],
                "saldo": e["saldo"],
                "ajuste": o.ajuste,
                "nota_ajuste": o.nota_ajuste,
                "en_curso": o.periodo_fin >= hoy,
                "reserva": RESERVA_DE.get(o.impuesto, "OTRA"),
                "notas": o.notas,
            }
        )
    return resultado


def pendientes(empresa, hoy: datetime.date) -> list[dict]:
    """Obligaciones cuyo periodo ya empezó y que no están pagadas: es «lo que debo aproximadamente»."""
    qs = (
        ObligacionTributaria.objects.filter(empresa=empresa, activo=True, periodo_inicio__lte=hoy)
        .select_related("empresa", "vencimiento_oficial")
        .prefetch_related("pagos")
    )
    return [o for o in con_estado(qs, hoy) if o["estado"] != "PAGADA"]


def recomendado_por_reserva(pend: list[dict]) -> dict[str, Decimal]:
    """Lo que conviene tener apartado en cada reserva: el saldo de cada obligación pendiente, una sola vez."""
    total: dict[str, Decimal] = {}
    for o in pend:
        total[o["reserva"]] = total.get(o["reserva"], CERO) + (o["saldo"] or CERO)
    return total


def periodo_iva_actual(empresa, hoy: datetime.date) -> Periodo | None:
    perfil = perfil_de(empresa)
    if not empresa.responsable_iva:
        return None
    return periodo_de(hoy, perfil.periodicidad_iva or Periodicidad.BIMESTRAL)
