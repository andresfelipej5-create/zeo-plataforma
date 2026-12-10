"""Reglas de negocio de egresos (E10-1) y gastos fijos (E10-2). Ver BUSINESS_PROCESSES.md P9.

Egresos
- Un egreso es dinero que salió de una empresa por algo que no es el pago de un costo de un trabajo (esos van en
  `costos`, para no contarlos dos veces).
- Empresa, categoría, cuenta, proveedor y gasto fijo deben estar activos al elegirlos (si ya estaban guardados, se
  conservan).
- Si paga un gasto fijo, es de la misma empresa y de la misma categoría que el gasto fijo (si no se indica la
  categoría, se toma la del gasto fijo).
- Nada se borra: un egreso registrado por error se anula (`activo=False`) y ya no se edita.

Gastos fijos (T-52)
- Un gasto fijo tiene un valor mensual. «Preparar el mes» copia ese valor al plan del mes de cada gasto activo que
  aún no lo tenga (nunca cambia un plan que ya existe). El plan de un mes se puede ajustar sin tocar los demás.
- El concepto no se repite dentro de la misma empresa (sin importar mayúsculas).
- Un gasto fijo con pagos asociados no cambia de empresa ni de categoría. No se borra: se desactiva.
"""

import datetime

from django.db import transaction

from .models import Egreso, GastoFijo, GastoFijoMes


class ErrorEgreso(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


CAMPOS = (
    "empresa",
    "fecha",
    "categoria",
    "concepto",
    "valor",
    "cuenta",
    "proveedor",
    "beneficiario",
    "gasto_fijo",
    "referencia",
    "notas",
    "origen_importacion",
)

# (campo, mensaje si se elige uno desactivado)
_DESACTIVADOS = (
    ("empresa", "Esa empresa está desactivada."),
    ("categoria", "Esa categoría está desactivada."),
    ("cuenta", "Esa cuenta está desactivada."),
    ("proveedor", "Ese proveedor está desactivado."),
    ("gasto_fijo", "Ese gasto fijo está desactivado."),
)


def _revisar_desactivados(datos: dict, objeto, nuevo: bool, campos=_DESACTIVADOS):
    """Algo desactivado no se elige; si el registro ya lo tenía, se conserva."""
    for campo, mensaje in campos:
        elegido = datos.get(campo)
        if elegido is not None and not elegido.activo and (nuevo or elegido.pk != getattr(objeto, f"{campo}_id")):
            raise ErrorEgreso(mensaje)


def _texto_obligatorio(datos: dict, campo: str, mensaje: str) -> dict:
    if campo not in datos:
        return datos
    datos = {**datos, campo: datos[campo].strip()}
    if not datos[campo]:
        raise ErrorEgreso(mensaje)
    return datos


# --- Egresos (E10-1) -----------------------------------------------------------------------------------------------


@transaction.atomic
def guardar_egreso(*, datos: dict, usuario, egreso: Egreso | None = None) -> Egreso:
    """Crea o edita un egreso. Al editar solo cambian los campos que vienen en `datos`."""
    nuevo = egreso is None
    if nuevo:
        egreso = Egreso(creado_por=usuario)
    else:
        egreso = Egreso.objects.select_for_update().get(pk=egreso.pk)
        if not egreso.activo:
            raise ErrorEgreso("Este egreso está anulado y ya no se edita.")

    _revisar_desactivados(datos, egreso, nuevo)
    if "valor" in datos and datos["valor"] <= 0:
        raise ErrorEgreso("El valor debe ser mayor que cero.")
    datos = _texto_obligatorio(datos, "concepto", "Escriba qué se pagó.")

    for campo in CAMPOS:
        if campo in datos:
            setattr(egreso, campo, datos[campo])
    gasto = egreso.gasto_fijo
    if gasto is not None and egreso.categoria_id is None:
        egreso.categoria = gasto.categoria
    if egreso.empresa_id is None:
        raise ErrorEgreso("Indique de qué empresa salió el dinero.")
    if egreso.categoria_id is None:
        raise ErrorEgreso("Elija la categoría del egreso.")
    if gasto is not None:
        if gasto.empresa_id != egreso.empresa_id:
            raise ErrorEgreso(f"El gasto fijo «{gasto.concepto}» es de otra empresa: el pago debe salir de la misma.")
        if gasto.categoria_id != egreso.categoria_id:
            raise ErrorEgreso(f"El gasto fijo «{gasto.concepto}» es de la categoría «{gasto.categoria.nombre}».")
    egreso.actualizado_por = usuario
    egreso.save()
    return egreso


@transaction.atomic
def anular_egreso(egreso: Egreso, usuario) -> Egreso:
    egreso = Egreso.objects.select_for_update().get(pk=egreso.pk)
    if not egreso.activo:
        raise ErrorEgreso("Este egreso ya estaba anulado.")
    egreso.activo = False
    egreso.actualizado_por = usuario
    egreso.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    return egreso


# --- Gastos fijos (E10-2) ------------------------------------------------------------------------------------------

CAMPOS_GASTO_FIJO = ("empresa", "categoria", "concepto", "valor", "dia_pago", "notas", "activo", "origen_importacion")


@transaction.atomic
def guardar_gasto_fijo(*, datos: dict, usuario, gasto: GastoFijo | None = None) -> GastoFijo:
    """Crea o edita un gasto fijo (también lo desactiva o lo reactiva con `activo`)."""
    nuevo = gasto is None
    if nuevo:
        gasto = GastoFijo(creado_por=usuario)
    else:
        gasto = GastoFijo.objects.select_for_update().get(pk=gasto.pk)
        if gasto.egresos.exists():
            if datos.get("empresa") is not None and datos["empresa"].pk != gasto.empresa_id:
                raise ErrorEgreso("Este gasto fijo ya tiene pagos: no se cambia de empresa.")
            if datos.get("categoria") is not None and datos["categoria"].pk != gasto.categoria_id:
                raise ErrorEgreso("Este gasto fijo ya tiene pagos: no se cambia de categoría.")

    _revisar_desactivados(datos, gasto, nuevo, _DESACTIVADOS[:2])
    datos = _texto_obligatorio(datos, "concepto", "Escriba el nombre del gasto fijo.")
    if "valor" in datos and datos["valor"] < 0:
        raise ErrorEgreso("El valor mensual no puede ser negativo.")
    dia = datos.get("dia_pago")
    if dia is not None and not 1 <= dia <= 31:
        raise ErrorEgreso("El día de pago va de 1 a 31.")

    for campo in CAMPOS_GASTO_FIJO:
        if campo in datos:
            setattr(gasto, campo, datos[campo])
    if gasto.empresa_id is None or gasto.categoria_id is None:
        raise ErrorEgreso("Indique la empresa y la categoría del gasto fijo.")
    repetido = GastoFijo.objects.filter(empresa_id=gasto.empresa_id, concepto__iexact=gasto.concepto).exclude(
        pk=gasto.pk
    )
    if repetido.exists():
        raise ErrorEgreso(f"Ya hay un gasto fijo «{gasto.concepto}» en esa empresa.")
    gasto.actualizado_por = usuario
    gasto.save()
    return gasto


def primer_dia(periodo: datetime.date) -> datetime.date:
    return periodo.replace(day=1)


@transaction.atomic
def preparar_mes(*, periodo: datetime.date, usuario, empresa=None) -> list[GastoFijoMes]:
    """Crea el plan del mes de cada gasto fijo activo que aún no lo tenga, con su valor mensual. Idempotente: un plan
    que ya existe no se toca. `empresa` = solo los de esa empresa (None = las dos). Devuelve los planes creados."""
    periodo = primer_dia(periodo)
    gastos = GastoFijo.objects.select_for_update().filter(activo=True)
    if empresa is not None:
        gastos = gastos.filter(empresa=empresa)
    ya = set(GastoFijoMes.objects.filter(periodo=periodo, gasto_fijo__in=gastos).values_list("gasto_fijo", flat=True))
    return GastoFijoMes.objects.bulk_create(
        GastoFijoMes(gasto_fijo=g, periodo=periodo, valor_planeado=g.valor, creado_por=usuario, actualizado_por=usuario)
        for g in gastos
        if g.pk not in ya
    )


@transaction.atomic
def planear_mes(*, gasto: GastoFijo, periodo: datetime.date, valor, usuario) -> GastoFijoMes:
    """Fija lo planeado de un gasto fijo en un mes (crea el plan o lo ajusta). No cambia los otros meses."""
    periodo = primer_dia(periodo)
    if valor < 0:
        raise ErrorEgreso("El valor planeado no puede ser negativo.")
    plan = GastoFijoMes.objects.select_for_update().filter(gasto_fijo=gasto, periodo=periodo).first()
    if plan is None:
        if not gasto.activo:
            raise ErrorEgreso("Este gasto fijo está desactivado: no se planea en meses nuevos.")
        plan = GastoFijoMes(gasto_fijo=gasto, periodo=periodo, creado_por=usuario)
    plan.valor_planeado = valor
    plan.actualizado_por = usuario
    plan.save()
    return plan
