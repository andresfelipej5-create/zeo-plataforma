"""Rentabilidad (E7-1, RF-70, RF-71): cuánto deja cada trabajo y, sumado, cada cliente, mes y empresa.

Regla (T-12, D-07): margen = valor del trabajo antes de IVA (`valor_neto`) − costos de proveedores vigentes del
trabajo. Sin gastos fijos ni egresos de la empresa (eso sería la utilidad de la empresa, otra etapa). El equipo propio
no genera costo (D-07), así que su valor queda como ganancia. Solo lee; nada se guarda.

- Trabajos cancelados no cuentan. Los que aún no están realizados se muestran, pero sus costos pueden no estar
  completos (`completo=False`).
- El mes de un trabajo es su `anio`/`mes` (el del trabajo, no el de la factura).
- Los agregados son sumas de los trabajos: el % de un grupo se calcula sobre sus sumas, nunca promediando porcentajes.
"""

from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.db.models import DecimalField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce

from apps.core.filters import filtrar_por_empresa
from apps.costos.models import CostoProyecto
from apps.proyectos.models import Proyecto

CERO = Decimal("0.00")
ORDENES = ("margen", "porcentaje", "valor", "costos", "mes")
_DINERO = DecimalField(max_digits=16, decimal_places=2)


def costo_que_cuenta():
    """Lo que cuenta de cada costo para el margen: su valor (lo que se le debe al proveedor).

    TODO(P-90): si la contadora define que el IVA de las compras es descontable, aquí se restaría ese IVA."""
    return "valor"


def _suma(qs, campo):
    return Coalesce(
        Subquery(qs.values("proyecto").annotate(t=Sum(campo)).values("t")[:1]), Value(CERO), output_field=_DINERO
    )


def proyectos_con_rentabilidad(qs=None):
    """Proyectos anotados con `costos_total`: la suma de sus costos vigentes."""
    qs = Proyecto.objects.all() if qs is None else qs
    costos = CostoProyecto.objects.filter(proyecto=OuterRef("pk"), activo=True)
    return qs.annotate(costos_total=_suma(costos, costo_que_cuenta()))


def porcentaje(margen: Decimal, valor: Decimal) -> Decimal | None:
    """% del margen sobre el valor, con un decimal. Sin valor no hay porcentaje (None)."""
    if not valor:
        return None
    return (margen * 100 / valor).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def _fila(p) -> dict:
    margen = p.valor_neto - p.costos_total
    return {
        "id": p.pk,
        "empresa": p.empresa.codigo,
        "cliente": p.cliente_id,
        "cliente_nombre": p.cliente.nombre,
        "referencia": p.referencia,
        "descripcion": p.descripcion,
        "anio": p.anio,
        "mes": p.mes,
        "estado": p.estado,
        "completo": p.estado == Proyecto.Estado.REALIZADO,
        "valor": p.valor_neto,
        "costos": p.costos_total,
        "margen": margen,
        "porcentaje": porcentaje(margen, p.valor_neto),
        "sin_costos": p.costos_total == 0,
    }


def _filtrar(filtros: dict):
    qs = Proyecto.objects.exclude(estado=Proyecto.Estado.CANCELADO).select_related("empresa", "cliente")
    qs = filtrar_por_empresa(qs, filtros.get("empresa"))
    if filtros.get("anio"):
        qs = qs.filter(anio=filtros["anio"])
    if filtros.get("mes"):
        qs = qs.filter(mes=filtros["mes"])
    if filtros.get("cliente"):
        qs = qs.filter(cliente_id=filtros["cliente"])
    if filtros.get("estado"):
        qs = qs.filter(estado=filtros["estado"])
    for palabra in (filtros.get("q") or "").split():
        qs = qs.filter(
            Q(cliente__nombre__icontains=palabra) | Q(referencia__icontains=palabra) | Q(descripcion__icontains=palabra)
        )
    return qs


def _total(filas: list[dict]) -> dict:
    valor = sum((f["valor"] for f in filas), CERO)
    costos = sum((f["costos"] for f in filas), CERO)
    margen = valor - costos
    return {
        "cantidad": len(filas),
        "valor": valor,
        "costos": costos,
        "margen": margen,
        "porcentaje": porcentaje(margen, valor),
        "con_perdida": sum(1 for f in filas if f["margen"] < 0),
        "sin_costos": sum(1 for f in filas if f["sin_costos"]),
        "incompletos": sum(1 for f in filas if not f["completo"]),
    }


def _agrupar(filas: list[dict], clave, nombre) -> list[dict]:
    grupos: dict = defaultdict(list)
    nombres = {}
    for f in filas:
        k = clave(f)
        grupos[k].append(f)
        nombres[k] = nombre(f)
    return [{"clave": k, "nombre": nombres[k], **_total(g)} for k, g in grupos.items()]


def _ordenar(filas: list[dict], orden: str) -> list[dict]:
    if orden == "porcentaje":
        return sorted(filas, key=lambda f: (f["porcentaje"] is None, f["porcentaje"] or 0))
    if orden == "valor":
        return sorted(filas, key=lambda f: -f["valor"])
    if orden == "costos":
        return sorted(filas, key=lambda f: -f["costos"])
    if orden == "mes":
        return sorted(filas, key=lambda f: (f["anio"], f["mes"], f["id"]))
    return sorted(filas, key=lambda f: -f["margen"])


def rentabilidad(filtros: dict) -> dict:
    """Totales, por mes, por cliente, por empresa, costos por concepto y la lista de trabajos.

    `filtros`: empresa, anio, mes, cliente, estado, q, orden (margen | porcentaje | valor | costos | mes)."""
    proyectos = proyectos_con_rentabilidad(_filtrar(filtros))
    filas = [_fila(p) for p in proyectos]
    por_mes = sorted(
        _agrupar(filas, lambda f: (f["anio"], f["mes"]), lambda f: f"{f['anio']}-{f['mes']:02d}"),
        key=lambda g: g["clave"],
    )
    for g in por_mes:
        g["clave"] = g["nombre"]
    por_cliente = sorted(
        _agrupar(filas, lambda f: f["cliente"], lambda f: f["cliente_nombre"]), key=lambda g: -g["margen"]
    )
    por_empresa = sorted(_agrupar(filas, lambda f: f["empresa"], lambda f: f["empresa"]), key=lambda g: g["clave"])
    return {
        "totales": _total(filas),
        "por_mes": por_mes,
        "por_cliente": por_cliente,
        "por_empresa": por_empresa,
        "por_concepto": costos_por_concepto([f["id"] for f in filas]),
        "proyectos": _ordenar(filas, filtros.get("orden") or "margen"),
    }


def costos_por_concepto(proyectos: list[int]) -> list[dict]:
    """En qué se va el dinero de los trabajos: costos vigentes por concepto (asistencia, equipo, transporte…)."""
    filas = (
        CostoProyecto.objects.filter(proyecto_id__in=proyectos, activo=True)
        .values("categoria_id", "categoria__nombre")
        .annotate(total=Sum(costo_que_cuenta()))
        .order_by("-total")
    )
    return [{"clave": f["categoria_id"], "nombre": f["categoria__nombre"], "costos": f["total"] or CERO} for f in filas]


def rentabilidad_proyecto(proyecto: Proyecto) -> dict:
    """La rentabilidad de un trabajo (para su ficha), con sus costos por concepto."""
    p = proyectos_con_rentabilidad(Proyecto.objects.filter(pk=proyecto.pk).select_related("empresa", "cliente")).get()
    return {**_fila(p), "por_concepto": costos_por_concepto([p.pk]), "cancelado": p.estado == Proyecto.Estado.CANCELADO}
