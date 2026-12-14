"""Consultas de egresos (E10-1) y gastos fijos (E10-2). Solo cuentan los egresos vigentes (los anulados no son dinero
que salió). Lo pagado de un gasto fijo se calcula con sus egresos; no se guarda."""

import calendar
import datetime
from decimal import Decimal

from django.db.models import Count, DecimalField, F, Q, Sum, Value
from django.db.models.functions import Coalesce

from apps.core.filters import filtrar_por_empresa

from .models import Egreso, FacturaEgreso, GastoFijo, GastoFijoMes

CERO = Decimal("0.00")


def resumen_egresos(queryset) -> dict:
    """Total y cantidad de los egresos vigentes de `queryset` (ya filtrado), y su reparto por categoría, de mayor a
    menor. Los anulados se cuentan aparte (`anulados`) para que la persona sepa que existen."""
    vigentes = queryset.filter(activo=True)
    por_categoria = (
        vigentes.order_by()
        .values("categoria", "categoria__nombre")
        .annotate(total=Sum("valor"), cantidad=Count("id"))
        .order_by("-total", "categoria__nombre")
    )
    total = vigentes.aggregate(total=Sum("valor"))["total"] or CERO
    return {
        "cantidad": vigentes.count(),
        "total": total,
        "anulados": queryset.filter(activo=False).count(),
        "por_categoria": [
            {
                "categoria": fila["categoria"],
                "nombre": fila["categoria__nombre"],
                "total": fila["total"],
                "cantidad": fila["cantidad"],
            }
            for fila in por_categoria
        ],
    }


# --- Gastos fijos del mes (E10-2) ----------------------------------------------------------------------------------

PENDIENTE, PARCIAL, PAGADO, SIN_PLAN = "PENDIENTE", "PARCIAL", "PAGADO", "SIN_PLAN"
_ORDEN_ESTADO = {PENDIENTE: 0, PARCIAL: 1, SIN_PLAN: 2, PAGADO: 3}


def ultimo_dia(periodo: datetime.date) -> datetime.date:
    return periodo.replace(day=calendar.monthrange(periodo.year, periodo.month)[1])


def estado_gasto(planeado: Decimal | None, pagado: Decimal) -> str:
    """PENDIENTE (nada pagado), PARCIAL (menos de lo planeado), PAGADO (lo planeado o más), SIN_PLAN (se pagó un gasto
    fijo que no estaba planeado en el mes)."""
    if planeado is None:
        return SIN_PLAN
    if pagado >= planeado:
        return PAGADO
    return PARCIAL if pagado > 0 else PENDIENTE


def fecha_pago(periodo: datetime.date, dia: int | None) -> datetime.date | None:
    """Día de pago dentro del mes; un día 31 en un mes de 30 días cae el último día."""
    if dia is None:
        return None
    return periodo.replace(day=min(dia, ultimo_dia(periodo).day))


def gastos_fijos_del_mes(periodo: datetime.date, hoy: datetime.date, empresa: str | None = None) -> dict:
    """Planeado vs pagado de cada gasto fijo en el mes de `periodo` (`empresa` = código, vacío o AMBAS = las dos).

    - Filas: los gastos planeados en el mes y los que tienen pagos en el mes aunque no estuvieran planeados.
    - `atrasado`: no está pagado del todo y su día de pago ya pasó (antes de `hoy`).
    - `sin_planear`: gastos activos sin plan en el mes (para ofrecer «Preparar el mes»).
    - `sin_asociar`: egresos vigentes del mes en categorías de gasto fijo que no dicen qué gasto fijo pagan.
    """
    periodo = periodo.replace(day=1)
    fin = ultimo_dia(periodo)
    planes = filtrar_por_empresa(GastoFijoMes.objects.filter(periodo=periodo), empresa, "gasto_fijo__empresa")
    egresos_mes = filtrar_por_empresa(
        Egreso.objects.filter(activo=True, fecha__range=(periodo, fin)), empresa, "empresa"
    )
    pagos = {
        f["gasto_fijo"]: f
        for f in egresos_mes.filter(gasto_fijo__isnull=False)
        .values("gasto_fijo")
        .annotate(total=Sum("valor"), cantidad=Count("id"))
    }
    planeado_por_gasto = {p.gasto_fijo_id: p for p in planes}
    gastos = GastoFijo.objects.filter(pk__in=set(planeado_por_gasto) | set(pagos)).select_related(
        "empresa", "categoria"
    )

    filas = []
    for g in gastos:
        plan = planeado_por_gasto.get(g.pk)
        planeado = plan.valor_planeado if plan else None
        pagado = pagos[g.pk]["total"] if g.pk in pagos else CERO
        estado = estado_gasto(planeado, pagado)
        cuando = fecha_pago(periodo, g.dia_pago)
        filas.append(
            {
                "gasto_fijo": g.pk,
                "concepto": g.concepto,
                "categoria": g.categoria_id,
                "categoria_nombre": g.categoria.nombre,
                "empresa": g.empresa.codigo,
                "activo": g.activo,
                "dia_pago": g.dia_pago,
                "fecha_pago": cuando,
                "plan": plan.pk if plan else None,
                "planeado": planeado,
                "pagado": pagado,
                "pagos": pagos[g.pk]["cantidad"] if g.pk in pagos else 0,
                "falta": max(planeado - pagado, CERO) if planeado is not None else CERO,
                "estado": estado,
                "atrasado": estado in (PENDIENTE, PARCIAL) and cuando is not None and cuando < hoy,
            }
        )
    filas.sort(key=lambda f: (_ORDEN_ESTADO[f["estado"]], f["dia_pago"] or 32, f["concepto"].lower()))

    activos = filtrar_por_empresa(GastoFijo.objects.filter(activo=True), empresa, "empresa")
    sin_planear = activos.exclude(pk__in=planes.values("gasto_fijo")).order_by("concepto")
    sueltos = egresos_mes.filter(gasto_fijo__isnull=True, categoria__es_gasto_fijo=True).aggregate(
        total=Sum("valor"), cantidad=Count("id")
    )
    planeado_total = sum((f["planeado"] for f in filas if f["planeado"] is not None), CERO)
    return {
        "periodo": f"{periodo:%Y-%m}",
        "planeado": planeado_total,
        "pagado": sum((f["pagado"] for f in filas), CERO),
        "falta": sum((f["falta"] for f in filas), CERO),
        "filas": filas,
        "sin_planear": [{"gasto_fijo": g.pk, "concepto": g.concepto, "valor": g.valor} for g in sin_planear],
        "sin_asociar": {"cantidad": sueltos["cantidad"], "total": sueltos["total"] or CERO},
    }


# --- Facturas de egreso por pagar (T-56) ---------------------------------------------------------------------------

_DINERO = DecimalField(max_digits=14, decimal_places=2)


def pagado_factura(factura: FacturaEgreso, sin: int | None = None) -> Decimal:
    """Lo que ya cubren los egresos vigentes de la factura: dinero + retención. `sin` = un egreso que no se cuenta
    (el que se está editando)."""
    pagos = factura.pagos.filter(activo=True)
    if sin is not None:
        pagos = pagos.exclude(pk=sin)
    return pagos.aggregate(t=Sum(F("valor") + F("retencion")))["t"] or CERO


def facturas_con_saldo(queryset):
    """Anota `pagado` (dinero + retención de los pagos vigentes) y `saldo` (total − pagado)."""
    return queryset.annotate(
        pagado=Coalesce(
            Sum(F("pagos__valor") + F("pagos__retencion"), filter=Q(pagos__activo=True)),
            Value(CERO),
            output_field=_DINERO,
        )
    ).annotate(saldo=F("total") - F("pagado"))


def categoria_sugerida(proveedor_id: int) -> int | None:
    """La categoría que se usó la última vez con ese proveedor (factura o egreso), para no preguntarla otra vez."""
    ultima_factura = (
        FacturaEgreso.objects.filter(proveedor_id=proveedor_id, activo=True).order_by("-fecha_emision", "-id").first()
    )
    ultimo_egreso = Egreso.objects.filter(proveedor_id=proveedor_id, activo=True).order_by("-fecha", "-id").first()
    candidatos = [(f.fecha_emision, f.categoria_id) for f in [ultima_factura] if f is not None] + [
        (e.fecha, e.categoria_id) for e in [ultimo_egreso] if e is not None
    ]
    return max(candidatos)[1] if candidatos else None
