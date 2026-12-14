"""Tablero, histórico, simulador y alertas del control tributario (solo leen; todo sale de `calculos` y `obligaciones`).

La pantalla principal responde tres preguntas: cuánto debo aproximadamente (obligaciones pendientes), cuánto tengo
reservado (saldo de las reservas) y qué debo hacer próximamente (vencimientos). El resto está al profundizar.
"""

import datetime
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from apps.core.formato import pesos

from . import calculos, obligaciones, reglas
from .calculos import CERO, q
from .models import AlertaRevisada, ObligacionTributaria, PagoObligacion, ReservaTributaria
from .perfil import obligaciones_aplicables, perfil_de
from .periodos import MESES, fin_de_mes, meses_entre, periodo_de, rango_anterior
from .services import saldo_reserva

AGRUPACIONES = {"mes": "MENSUAL", "bimestre": "BIMESTRAL", "cuatrimestre": "CUATRIMESTRAL", "anio": "ANUAL"}


def variacion(actual: Decimal, anterior: Decimal) -> Decimal | None:
    """Variación porcentual (12.5 = +12,5 %). Sin base anterior no hay porcentaje (no se inventa un 100 %)."""
    if not anterior:
        return None
    return ((actual - anterior) / abs(anterior) * 100).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


# --- Cifras de un rango ---------------------------------------------------------------------------------------------


def cifras(empresa, desde: datetime.date, hasta: datetime.date) -> dict:
    generado = calculos.iva_generado(empresa, desde, hasta)
    recaudado = calculos.iva_recaudado(empresa, desde, hasta)
    descontable = calculos.iva_descontable(empresa, desde, hasta)
    recibidas = calculos.retenciones_recibidas(empresa, desde, hasta)
    practicadas = calculos.retenciones_practicadas(empresa, desde, hasta)
    return {
        "ventas": generado["ventas"],
        "iva_generado": generado["iva"],
        "iva_recaudado": recaudado["iva"],
        "iva_descontable": descontable["procedente"],
        "iva_descontable_por_revisar": descontable["potencial"] + descontable["pendiente"],
        "iva_estimado": generado["iva"] - descontable["procedente"] - recibidas["iva"],
        "retenciones_recibidas": recibidas["total"],
        "retenciones_practicadas": practicadas["total"],
        "_detalle": {
            "generado": generado,
            "descontable": descontable,
            "recibidas": recibidas,
            "practicadas": practicadas,
        },  # fmt: skip
    }


def serie_mensual(empresa, desde: datetime.date, hasta: datetime.date, base: dict | None = None) -> list[dict]:
    """Las cifras de cada mes del rango, agrupando los documentos ya consultados (sin repetir consultas)."""
    d = (base or cifras(empresa, desde, hasta))["_detalle"]
    meses = {m: defaultdict(lambda: CERO) for m in meses_entre(desde, hasta)}
    for f in d["generado"]["documentos"]:
        meses[f["fecha"].replace(day=1)]["iva_generado"] += f["iva"]
        meses[f["fecha"].replace(day=1)]["ventas"] += f["subtotal"]
    for f in d["descontable"]["facturas"]:
        clave = "iva_descontable" if f["estado"] == "VALIDADO" else "iva_descontable_por_revisar"
        if f["estado"] in ("VALIDADO", "POTENCIAL", "PENDIENTE"):
            meses[f["periodo_descuento"].replace(day=1)][clave] += f["iva"]
    for f in d["recibidas"]["retenciones"]:
        mes = meses[f["periodo"]]
        mes["retenciones_recibidas"] += f["retencion_fuente"] + f["retencion_ica"] + f["retencion_iva"]
        mes["retencion_iva"] += f["retencion_iva"]
    for f in d["practicadas"]["retenciones"]:
        meses[f["periodo"]]["retenciones_practicadas"] += f["retencion_fuente"] + f["retencion_ica"]
    serie = []
    for mes, v in meses.items():
        serie.append(
            {
                "mes": mes,
                "nombre": f"{MESES[mes.month - 1][:3]} {mes.year}",
                "ventas": v["ventas"],
                "iva_generado": v["iva_generado"],
                "iva_descontable": v["iva_descontable"],
                "iva_descontable_por_revisar": v["iva_descontable_por_revisar"],
                "iva_estimado": v["iva_generado"] - v["iva_descontable"] - v["retencion_iva"],
                "retenciones_recibidas": v["retenciones_recibidas"],
                "retenciones_practicadas": v["retenciones_practicadas"],
            }
        )
    return serie


# --- Reservas -------------------------------------------------------------------------------------------------------


def reservas(empresa, pendientes: list[dict]) -> dict:
    recomendado = obligaciones.recomendado_por_reserva(pendientes)
    filas, total = [], defaultdict(lambda: CERO)
    tipos_con_reserva = set()
    for r in ReservaTributaria.objects.filter(empresa=empresa, activo=True).select_related("cuenta"):
        s = saldo_reserva(r)
        rec = recomendado.get(r.tipo, CERO) if r.tipo != "OTRA" else CERO
        tipos_con_reserva.add(r.tipo)
        filas.append(
            {
                "id": r.pk,
                "tipo": r.tipo,
                "nombre": r.nombre,
                "cuenta": r.cuenta.nombre if r.cuenta else "",
                **s,
                "recomendado": rec,
                "diferencia": max(rec - s["saldo"], CERO),
            }
        )
        for k in ("saldo", "apartado", "transferido", "pagado", "retirado"):
            total[k] += s[k]
    # Lo recomendado de impuestos sin reserva creada también cuenta (para no esconder la diferencia).
    sin_reserva = [
        {"tipo": t, "recomendado": v} for t, v in recomendado.items() if t not in tipos_con_reserva and v > 0
    ]
    total_recomendado = sum(recomendado.values(), CERO)
    return {
        "reservas": filas,
        "sin_reserva": sin_reserva,
        "recomendado": total_recomendado,
        "reservado": total["saldo"],
        "con_soporte_bancario": total["transferido"],
        "utilizado": total["pagado"],
        "retirado": total["retirado"],
        "diferencia": max(total_recomendado - total["saldo"], CERO),
        "sobrante": max(total["saldo"] - total_recomendado, CERO),
    }


def _hay_obligaciones(empresa, anio: int) -> bool:
    return ObligacionTributaria.objects.filter(empresa=empresa, activo=True, periodo_fin__year=anio).exists()


# --- Tablero --------------------------------------------------------------------------------------------------------


def tablero(empresa, desde: datetime.date, hasta: datetime.date, hoy: datetime.date, usuario) -> dict:
    pend = obligaciones.pendientes(empresa, hoy)
    res = reservas(empresa, pend)
    actual = cifras(empresa, desde, hasta)
    ant_desde, ant_hasta = rango_anterior(desde, hasta)
    anterior = cifras(empresa, ant_desde, ant_hasta)
    claves = ("iva_generado", "iva_recaudado", "iva_descontable", "iva_estimado", "retenciones_recibidas",
              "retenciones_practicadas", "ventas")  # fmt: skip
    indicadores = {
        k: {"valor": actual[k], "anterior": anterior[k], "variacion": variacion(actual[k], anterior[k])} for k in claves
    }
    indicadores["iva_descontable"]["por_revisar"] = actual["iva_descontable_por_revisar"]
    proximas = sorted(
        [o for o in pend if o["fecha_vencimiento"]],
        key=lambda o: o["fecha_vencimiento"],
    )
    en_30 = [o for o in proximas if (o["fecha_vencimiento"] - hoy).days <= 30]
    retenciones_por_pagar = sum(
        (o["saldo"] for o in pend if o["impuesto"] in ("RETEFUENTE", "RETEICA", "AUTORRETENCION")), CERO
    )
    debo = sum((o["saldo"] for o in pend), CERO)
    serie = serie_mensual(empresa, desde, hasta, actual)
    comparativo = defaultdict(lambda: CERO)
    for o in pend:
        comparativo[o["impuesto"]] += o["saldo"]
    return {
        "hoy": hoy,
        "rango": {"desde": desde, "hasta": hasta},
        "rango_anterior": {"desde": ant_desde, "hasta": ant_hasta},
        "claves": {
            "debo": debo,
            "debo_por_validar": any(o["estimado_por_validar"] for o in pend),
            "obligaciones_pendientes": len(pend),
            "sin_fecha": sum(1 for o in pend if o["fecha_vencimiento"] is None),
            "obligaciones_creadas": _hay_obligaciones(empresa, hoy.year),
            "reservado": res["reservado"],
            "recomendado": res["recomendado"],
            "diferencia": res["diferencia"],
            "con_soporte_bancario": res["con_soporte_bancario"],
            "proximas": proximas[:4],
        },
        "indicadores": {
            **indicadores,
            "retenciones_por_pagar": {"valor": retenciones_por_pagar},
            "dinero_reservado": {"valor": res["reservado"]},
            "proximas_obligaciones": {"valor": len(en_30)},
        },
        "serie": serie,
        "comparativo_obligaciones": [{"impuesto": k, "saldo": v} for k, v in comparativo.items()],
        "reservas": res["reservas"],
        "alertas": alertas(empresa, hoy, usuario, pend=pend, res=res),
    }


# --- Histórico ------------------------------------------------------------------------------------------------------


def historico(empresa, desde: datetime.date, hasta: datetime.date, agrupacion: str) -> dict:
    periodicidad = AGRUPACIONES[agrupacion]
    serie = serie_mensual(empresa, desde, hasta)
    grupos: dict = {}
    for m in serie:
        p = periodo_de(m["mes"], periodicidad)
        g = grupos.setdefault(p.clave, {"periodo": p.como_dict(), **{k: CERO for k in m if k not in ("mes", "nombre")}})
        for k, v in m.items():
            if k not in ("mes", "nombre"):
                g[k] += v
    pagos = PagoObligacion.objects.filter(
        obligacion__empresa=empresa, activo=True, fecha__range=(desde, hasta)
    ).values_list("fecha", "valor")
    reservas_empresa = list(ReservaTributaria.objects.filter(empresa=empresa))
    filas = list(grupos.values())
    for g in filas:
        inicio, fin = g["periodo"]["inicio"], g["periodo"]["fin"]
        g["impuestos_pagados"] = sum((v for f, v in pagos if inicio <= f <= fin), CERO)
        g["reservado"] = sum((saldo_reserva(r, min(fin, hasta))["saldo"] for r in reservas_empresa), CERO)
    claves = ("iva_generado", "iva_descontable", "iva_estimado", "retenciones_recibidas", "retenciones_practicadas",
              "impuestos_pagados", "reservado", "ventas")  # fmt: skip
    for i, g in enumerate(filas):
        g["variacion"] = {k: (variacion(g[k], filas[i - 1][k]) if i else None) for k in claves}
    # Cambios importantes: variaciones de más del 30 % en el IVA generado o el estimado.
    cambios = []
    for g in filas[1:]:
        for k, nombre in (("iva_generado", "El IVA generado"), ("iva_estimado", "El IVA estimado por pagar")):
            v = g["variacion"][k]
            if v is not None and abs(v) >= 30:
                cambios.append(
                    f"{nombre} {'subió' if v > 0 else 'bajó'} {abs(v)} % en {g['periodo']['nombre'].lower()}."
                )
    return {"agrupacion": agrupacion, "periodos": filas, "cambios": cambios}


# --- Simulador ------------------------------------------------------------------------------------------------------

ESCENARIOS = {"conservador": Decimal("-10"), "moderado": Decimal("0"), "crecimiento": Decimal("15")}


def simular(empresa, *, hoy: datetime.date, meses_base: int, horizonte: int, crecimiento: Decimal,
            ventas_mensuales: Decimal | None = None) -> dict:  # fmt: skip
    """Proyección (no es una obligación real). Toma el promedio de los últimos `meses_base` meses completos y aplica
    `crecimiento` (% sobre el nivel mensual de ventas). Las proporciones de IVA, compras y retenciones son las de ese
    histórico; si no hay historia de IVA se usa la tarifa general vigente."""
    fin_base = hoy.replace(day=1) - datetime.timedelta(days=1)
    meses_atras = fin_base.year * 12 + fin_base.month - 1 - (meses_base - 1)
    inicio_base = datetime.date(meses_atras // 12, meses_atras % 12 + 1, 1)
    base = cifras(empresa, inicio_base, fin_base)
    n = Decimal(len(meses_entre(inicio_base, fin_base)))
    ventas_hist = base["ventas"] / n
    hipotesis, limitaciones = [], []
    if ventas_hist and base["ventas"]:
        p_iva = base["iva_generado"] / base["ventas"]
        p_desc = base["iva_descontable"] / base["ventas"]
        p_recib = base["retenciones_recibidas"] / base["ventas"]
        hipotesis.append(
            f"El IVA, las compras con IVA y las retenciones guardan la misma proporción sobre las ventas que en los "
            f"últimos {meses_base} meses ({inicio_base:%m/%Y} a {fin_base:%m/%Y})."
        )
    else:
        regla = reglas.regla("IVA_GENERAL", hoy)
        p_iva = regla.valor if (regla and empresa.responsable_iva) else CERO
        p_desc = p_recib = CERO
        hipotesis.append("No hay ventas en el periodo base: el IVA se calcula con la tarifa general vigente y sin "
                         "compras ni retenciones.")  # fmt: skip
    practicadas_mes = base["retenciones_practicadas"] / n
    nivel = ventas_mensuales if ventas_mensuales is not None else ventas_hist
    proyectado = q(nivel * (1 + crecimiento / 100))
    origen_nivel = "escritas por ti" if ventas_mensuales is not None else "promedio histórico"
    hipotesis.append(
        f"Ventas mensuales de {pesos(nivel)} ({origen_nivel})"
        f" con un cambio de {crecimiento} %: {pesos(proyectado)} al mes."
    )
    hipotesis.append("Las retenciones que la empresa practica se mantienen en su promedio mensual.")
    limitaciones += [
        "Es una proyección: no es una obligación real ni un valor para declarar.",
        "No incluye renta, ICA ni saldos a favor anteriores.",
        "Supone que todo el IVA de compras que ya se validó sigue siendo descontable.",
    ]
    meses, acumulado = [], CERO
    mes = hoy.replace(day=1)
    for _ in range(horizonte):
        iva = q(proyectado * p_iva)
        desc = q(proyectado * p_desc)
        recib = q(proyectado * p_recib)
        pract = q(practicadas_mes)
        estimado = max(iva - desc, CERO)
        acumulado += estimado + pract
        meses.append(
            {
                "mes": mes,
                "nombre": f"{MESES[mes.month - 1][:3]} {mes.year}",
                "ventas": proyectado,
                "iva_generado": iva,
                "iva_descontable": desc,
                "iva_estimado": estimado,
                "retenciones_recibidas": recib,
                "retenciones_practicadas": pract,
                "reservar_acumulado": acumulado,
            }
        )
        mes = (mes + datetime.timedelta(days=32)).replace(day=1)
    totales = {k: sum((m[k] for m in meses), CERO) for k in ("ventas", "iva_generado", "iva_descontable",
                                                                 "iva_estimado", "retenciones_recibidas",
                                                                 "retenciones_practicadas")}  # fmt: skip
    totales["reservar"] = acumulado
    return {
        "es_proyeccion": True,
        "base": {
            "desde": inicio_base,
            "hasta": fin_base,
            "ventas_promedio": q(ventas_hist),
            "proporcion_iva": p_iva.quantize(Decimal("0.0001")),
        },  # fmt: skip
        "crecimiento": crecimiento,
        "meses": meses,
        "totales": totales,
        "hipotesis": hipotesis,
        "limitaciones": limitaciones,
    }


# --- Alertas --------------------------------------------------------------------------------------------------------


def alertas(empresa, hoy: datetime.date, usuario, *, pend=None, res=None) -> list[dict]:
    """Alertas claras y accionables, sin duplicados (una clave por situación) y sin las que la persona ya revisó."""
    pend = pend if pend is not None else obligaciones.pendientes(empresa, hoy)
    res = res if res is not None else reservas(empresa, pend)
    lista: list[dict] = []

    def agregar(clave, tono, titulo, mensaje, seccion):
        clave = f"{empresa.codigo}|{clave}"
        if not any(a["clave"] == clave for a in lista):
            lista.append({"clave": clave, "tono": tono, "titulo": titulo, "mensaje": mensaje, "seccion": seccion})

    for o in pend:
        if o["estado"] in ("VENCIDA", "PROXIMA"):
            dias = (o["fecha_vencimiento"] - hoy).days
            cuando = "venció" if dias < 0 else ("vence hoy" if dias == 0 else f"vence en {dias} días")
            agregar(
                f"vence|{o['id']}|{o['estado']}",
                "peligro" if dias < 0 else "alerta",
                f"{o['nombre']} {cuando}",
                f"Fecha límite: {o['fecha_vencimiento']:%d/%m/%Y}. Valor estimado: {pesos(o['saldo'])}.",
                "calendario",
            )
    if res["diferencia"] > 0:
        agregar(
            f"reserva|{q(res['diferencia'])}",
            "alerta",
            "Te falta reservar dinero",
            f"Te recomendamos reservar {pesos(res['diferencia'])} adicionales para cubrir el valor estimado de tus "
            "obligaciones.",
            "reservas",
        )
    if not _hay_obligaciones(empresa, hoy.year):
        agregar(
            f"sin_obligaciones|{hoy.year}",
            "alerta",
            f"Crea tus obligaciones de {hoy.year}",
            "Así la plataforma calcula cuánto debes y te avisa cuándo vence cada impuesto. Es un clic en «Calendario».",
            "calendario",
        )
    perfil = perfil_de(empresa)
    faltantes = [f for o in obligaciones_aplicables(empresa, perfil) for f in o["falta"]]
    if perfil.pk is None or faltantes:
        agregar(
            f"perfil|{len(faltantes)}",
            "alerta",
            "Completa tu perfil tributario",
            "Sin estos datos no sabemos qué impuestos te tocan ni cuándo vencen: " + " ".join(dict.fromkeys(faltantes))
            if faltantes
            else "Confirma qué impuestos te corresponden para calcular tus obligaciones.",
            "perfil",
        )
    if empresa.responsable_iva:
        p = periodo_de(hoy, perfil.periodicidad_iva or "BIMESTRAL")
        gen = calculos.iva_generado(empresa, p.inicio, min(p.fin, hoy))["iva"]
        if gen > 0:
            agregar(
                f"iva_generado|{p.clave}|{gen}",
                "neutro",
                "IVA generado en este periodo",
                f"Durante {p.nombre.lower()} has generado {pesos(gen)} de IVA en tus ventas.",
                "iva",
            )
        por_cobrar = calculos.iva_por_recaudar(empresa)["iva_pendiente"]
        if por_cobrar > 0:
            agregar(
                f"iva_por_cobrar|{por_cobrar}",
                "neutro",
                "IVA de facturas sin cobrar",
                f"Tienes {pesos(por_cobrar)} de IVA asociado a facturas que todavía no has cobrado. "
                "Ojo: ese IVA se declara aunque no lo hayas recibido.",
                "iva",
            )
        anio = datetime.date(hoy.year, 1, 1)
        desc = calculos.iva_descontable(empresa, anio, hoy)
        por_revisar = sum(1 for f in desc["facturas"] if f["estado"] in ("POTENCIAL", "PENDIENTE"))
        if por_revisar:
            agregar(
                f"compras|{por_revisar}",
                "neutro",
                "Compras con IVA por revisar",
                f"{por_revisar} facturas de compra tienen IVA que podría bajar tu IVA por pagar "
                "si tu contador lo valida.",
                "iva",
            )
    recibidas = calculos.retenciones_recibidas(empresa, datetime.date(hoy.year, 1, 1), hoy)
    if recibidas["total"] > 0:
        agregar(
            f"retenciones|{recibidas['total']}",
            "exito",
            "Retenciones a tu favor",
            f"Tienes {pesos(recibidas['total'])} registrados en retenciones que te han practicado este año: podrían "
            "descontarse de tus impuestos.",
            "retenciones",
        )
    revisadas = set(AlertaRevisada.objects.filter(usuario=usuario, empresa=empresa).values_list("clave", flat=True))
    orden = {"peligro": 0, "alerta": 1, "neutro": 2, "exito": 3}
    return sorted([a for a in lista if a["clave"] not in revisadas], key=lambda a: orden[a["tono"]])


def obligaciones_del_calendario(empresa, desde: datetime.date, hasta: datetime.date, hoy: datetime.date) -> list[dict]:
    qs = (
        ObligacionTributaria.objects.filter(empresa=empresa, activo=True)
        .filter(fecha_vencimiento__range=(desde, hasta))
        .select_related("empresa", "vencimiento_oficial")
        .prefetch_related("pagos")
    )
    sin_fecha = (
        ObligacionTributaria.objects.filter(
            empresa=empresa,
            activo=True,
            fecha_vencimiento__isnull=True,
            periodo_inicio__lte=fin_de_mes(hasta.year, hasta.month),
        )
        .select_related("empresa", "vencimiento_oficial")
        .prefetch_related("pagos")
    )
    return obligaciones.con_estado(list(qs) + list(sin_fecha), hoy)
