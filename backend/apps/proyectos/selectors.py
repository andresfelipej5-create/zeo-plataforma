"""Consultas de lectura de proyectos: búsqueda en lenguaje sencillo y resumen."""

import datetime
import unicodedata
from decimal import Decimal

from django.db.models import Count, Q, QuerySet, Sum

from .models import Programacion, Proyecto

MESES = {
    "enero": 1,
    "febrero": 2,
    "marzo": 3,
    "abril": 4,
    "mayo": 5,
    "junio": 6,
    "julio": 7,
    "agosto": 8,
    "septiembre": 9,
    "setiembre": 9,
    "octubre": 10,
    "noviembre": 11,
    "diciembre": 12,
}


def _normalizar(texto: str) -> str:
    sin_tildes = unicodedata.normalize("NFD", texto).encode("ascii", "ignore").decode()
    return sin_tildes.lower()


def buscar_proyectos(queryset: QuerySet[Proyecto], texto: str) -> QuerySet[Proyecto]:
    """Búsqueda como se habla: "rio septiembre", "fusion 2026", "ZEO-2026-0003".

    Cada palabra debe cumplirse: un mes escrito con letras filtra por mes; un año (4 cifras) filtra por año;
    cualquier otra palabra se busca en cliente, referencia, descripción, número de cotización y notas.
    """
    for palabra in texto.split():
        normal = _normalizar(palabra)
        if normal in MESES:
            queryset = queryset.filter(mes=MESES[normal])
        elif len(palabra) == 4 and palabra.isdigit() and 2000 <= int(palabra) <= 2100:
            queryset = queryset.filter(anio=int(palabra))
        else:
            queryset = queryset.filter(
                Q(cliente__nombre__icontains=palabra)
                | Q(cliente__razon_social__icontains=palabra)
                | Q(referencia__icontains=palabra)
                | Q(descripcion__icontains=palabra)
                | Q(cotizacion__numero__icontains=palabra)
                | Q(notas__icontains=palabra)
            )
    return queryset


def agenda(programacion: QuerySet[Programacion], proyectos: QuerySet[Proyecto], hoy: datetime.date, dias: int = 7):
    """Recordatorio del día (T-34): lo agendado de hoy a `hoy + dias`, sin proyectos cancelados, y cuántos
    proyectos programados no tienen ningún día en el calendario."""
    proximos = (
        programacion.filter(activo=True, fecha__range=(hoy, hoy + datetime.timedelta(days=dias)))
        .exclude(proyecto__estado=Proyecto.Estado.CANCELADO)
        .order_by("fecha", "hora_inicio", "id")
    )
    con_dias = Programacion.objects.filter(activo=True).values("proyecto_id")
    sin_agendar = proyectos.filter(estado=Proyecto.Estado.PROGRAMADO).exclude(pk__in=con_dias).count()
    return {"hoy": hoy, "dias": proximos, "sin_agendar": sin_agendar}


def resumen_proyectos(queryset: QuerySet[Proyecto]) -> dict:
    """Cantidad y valor neto total por estado, sobre los proyectos ya filtrados."""
    filas = queryset.order_by().values("estado").annotate(cantidad=Count("id"), valor=Sum("valor_neto"))
    por_estado = {e: {"cantidad": 0, "valor": Decimal("0.00")} for e in Proyecto.Estado.values}
    for fila in filas:
        por_estado[fila["estado"]] = {"cantidad": fila["cantidad"], "valor": fila["valor"] or Decimal("0.00")}
    vigentes = [e for e in Proyecto.Estado.values if e != Proyecto.Estado.CANCELADO]
    return {
        "por_estado": {e: {"cantidad": d["cantidad"], "valor": str(d["valor"])} for e, d in por_estado.items()},
        "total_cantidad": sum(d["cantidad"] for d in por_estado.values()),
        "valor_neto": str(sum((por_estado[e]["valor"] for e in vigentes), Decimal("0.00"))),
    }
