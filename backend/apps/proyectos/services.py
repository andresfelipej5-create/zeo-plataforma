"""Reglas de negocio de proyectos (E3): creación al aprobar una cotización, guardado y programación de días.

Valor neto del proyecto = total antes de IVA de la cotización (= subtotal si no se sumaron retenciones),
BUSINESS_PROCESSES.md P2. El desglose por concepto suma siempre el valor neto.
Cambios después de aprobar (D-32): el valor y el desglose de un proyecto que viene de una cotización no se editan
aquí; se crea una nueva versión de la cotización y, al aprobarla, el proyecto se actualiza (`actualizar_desde_version`).
"""

import datetime
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction

from apps.cotizaciones.models import Cotizacion
from apps.cotizaciones.services import ErrorCotizacion, registrar_al_aprobar

from .models import Programacion, Proyecto, ProyectoDesglose

CERO = Decimal("0.00")
CENTAVO = Decimal("0.01")
MAX_DIAS_AGENDAR = 62


class ErrorProyecto(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


# --- Desglose ----------------------------------------------------------------------------------------------------


def repartir(total: Decimal, pesos: dict[int, Decimal]) -> dict[int, Decimal]:
    """Reparte `total` en proporción a `pesos`, a centavos, y garantiza que la suma sea exactamente `total`.

    Método del mayor residuo: se redondea hacia abajo y los centavos sobrantes van a las partes con mayor residuo.
    """
    suma = sum(pesos.values(), CERO)
    if not pesos or suma == 0:
        return dict.fromkeys(pesos, CERO)
    exactos = {k: total * p / suma for k, p in pesos.items()}
    partes = {k: v.quantize(CENTAVO, rounding="ROUND_DOWN") for k, v in exactos.items()}
    sobrante = int(((total - sum(partes.values(), CERO)) / CENTAVO).to_integral_value(rounding=ROUND_HALF_UP))
    for k in sorted(exactos, key=lambda k: exactos[k] - partes[k], reverse=True)[:sobrante]:
        partes[k] += CENTAVO
    return partes


def desglose_de_cotizacion(cotizacion: Cotizacion) -> dict[int, Decimal]:
    """Valor por concepto (categoría) a partir de los ítems; suma exactamente el valor neto (total antes de IVA).

    Sin retenciones sumadas, cada concepto = Σ totales de sus ítems.
    TODO(P-08): si se sumaron retenciones, la diferencia (total antes de IVA − subtotal) se reparte en proporción
    a cada concepto. Confirmar con Johan cuando se defina la fórmula de "sumar retenciones".
    """
    por_categoria: dict[int, Decimal] = defaultdict(lambda: CERO)
    for item in cotizacion.items.all():
        por_categoria[item.categoria_id] += item.valor_total
    return repartir(cotizacion.total_antes_iva, dict(por_categoria))


def _guardar_desglose(proyecto: Proyecto, desglose: dict[int, Decimal], usuario) -> None:
    proyecto.desglose.all().delete()
    ProyectoDesglose.objects.bulk_create(
        ProyectoDesglose(proyecto=proyecto, categoria_id=cat, valor=valor, creado_por=usuario, actualizado_por=usuario)
        for cat, valor in desglose.items()
        if valor > 0
    )


# --- Creación desde la cotización (E3-1) -------------------------------------------------------------------------


def _periodo(fecha: datetime.date) -> dict:
    return {"anio": fecha.year, "mes": fecha.month}


# Validaciones que otros módulos registran para cuando cambia el valor de un proyecto (p. ej. facturación revisa que
# no se haya facturado más que el valor nuevo). Firma: funcion(proyecto, nuevo_valor) -> None; lanza ErrorProyecto.
# Así proyectos no importa facturación (CLAUDE.md §3: dependencias en un solo sentido).
_AL_CAMBIAR_VALOR: list = []


def registrar_al_cambiar_valor(funcion):
    if funcion not in _AL_CAMBIAR_VALOR:
        _AL_CAMBIAR_VALOR.append(funcion)
    return funcion


def actualizar_desde_version(cotizacion: Cotizacion, usuario, datos: dict) -> Proyecto:
    """Nueva versión aprobada de una cotización (D-32): el proyecto existente pasa a apuntar a ella y toma su valor
    y su desglose. Fechas y programación se mantienen salvo que la aprobación traiga fechas nuevas."""
    try:
        proyecto = Proyecto.objects.select_for_update().get(cotizacion_id=cotizacion.version_anterior_id)
    except Proyecto.DoesNotExist:
        raise ErrorCotizacion("La versión anterior no tiene proyecto: no hay qué actualizar.") from None
    if proyecto.estado == Proyecto.Estado.CANCELADO:
        raise ErrorCotizacion("El trabajo de esta cotización está cancelado: no se le aprueba una versión nueva.")
    try:
        for validar in _AL_CAMBIAR_VALOR:
            validar(proyecto, cotizacion.total_antes_iva)
    except ErrorProyecto as error:
        raise ErrorCotizacion(str(error)) from error
    proyecto.cotizacion = cotizacion
    proyecto.valor_neto = cotizacion.total_antes_iva
    if datos.get("fecha_inicio"):
        proyecto.fecha_inicio = datos["fecha_inicio"]
        proyecto.fecha_fin = datos.get("fecha_fin")
        proyecto.anio, proyecto.mes = proyecto.fecha_inicio.year, proyecto.fecha_inicio.month
    proyecto.actualizado_por = usuario
    proyecto.save()
    _guardar_desglose(proyecto, desglose_de_cotizacion(cotizacion), usuario)
    return proyecto


@registrar_al_aprobar
def crear_desde_cotizacion(cotizacion: Cotizacion, usuario, datos: dict) -> Proyecto:
    """Crea el proyecto de una cotización recién aprobada (misma transacción que la aprobación).

    Si es una versión nueva de una cotización ya aprobada (D-32), no crea otro: actualiza el que ya existe.
    Año y mes: los de la fecha de inicio si se indicó; si no, los de la aprobación (se ajustan al poner fechas).
    """
    if cotizacion.version_anterior_id:
        return actualizar_desde_version(cotizacion, usuario, datos)
    if Proyecto.objects.filter(cotizacion=cotizacion).exists():
        raise ErrorCotizacion("Esta cotización ya tiene un proyecto.")
    inicio = datos.get("fecha_inicio")
    fin = datos.get("fecha_fin")
    descripcion = " · ".join(t for t in (cotizacion.trabajo, cotizacion.concepto_general) if t)[:250]
    proyecto = Proyecto.objects.create(
        empresa=cotizacion.empresa,
        cliente=cotizacion.cliente,
        cotizacion=cotizacion,
        referencia=cotizacion.referencia,
        descripcion=descripcion,
        fecha_inicio=inicio,
        fecha_fin=fin,
        valor_neto=cotizacion.total_antes_iva,
        creado_por=usuario,
        actualizado_por=usuario,
        **_periodo(inicio or cotizacion.fecha_aprobacion or datetime.date.today()),
    )
    _guardar_desglose(proyecto, desglose_de_cotizacion(cotizacion), usuario)
    return proyecto


# --- Guardar (crear sin cotización / editar) ---------------------------------------------------------------------

# `dias_texto_origen` y `origen_importacion` solo los envía la migración (la API no los expone).
CAMPOS_PROYECTO = (
    "cliente",
    "referencia",
    "descripcion",
    "fecha_inicio",
    "fecha_fin",
    "anio",
    "mes",
    "notas",
    "dias_texto_origen",
    "origen_importacion",
)


@transaction.atomic
def guardar_proyecto(
    *,
    datos: dict,
    desglose: list[dict] | None,
    usuario,
    proyecto: Proyecto | None = None,
    empresa=None,
    agendar: dict | None = None,
) -> Proyecto:
    """Crea (con `empresa`) o actualiza un proyecto.

    - Si hay fecha de inicio, el año y mes del proyecto salen de ella (no se escriben a mano).
    - Proyecto sin cotización: si trae desglose, el valor neto = suma del desglose; si no, el valor escrito.
    - Proyecto que viene de una cotización: el valor y el desglose no se cambian aquí; se ajusta la cotización con
      una nueva versión (D-32).
    - `agendar` ({desde, hasta, descripcion, lugar, hora_inicio, hora_fin}): agenda esos días en la misma transacción
      (crear un trabajo desde el calendario, T-33). Si el proyecto no tiene fechas, toma las del rango.
    """
    if proyecto is None:
        if empresa is None:
            raise ErrorProyecto("Indique la empresa.")
        proyecto = Proyecto(empresa=empresa, creado_por=usuario)
    else:
        proyecto = Proyecto.objects.select_for_update().get(pk=proyecto.pk)

    for campo in CAMPOS_PROYECTO:
        if campo in datos:
            setattr(proyecto, campo, datos[campo])
    if agendar and not proyecto.fecha_inicio:
        proyecto.fecha_inicio = agendar["desde"]
        if agendar["hasta"] > agendar["desde"] and not proyecto.fecha_fin:
            proyecto.fecha_fin = agendar["hasta"]
    if proyecto.fecha_inicio:
        proyecto.anio, proyecto.mes = proyecto.fecha_inicio.year, proyecto.fecha_inicio.month
    if not proyecto.anio or not proyecto.mes:
        raise ErrorProyecto("Indique la fecha de inicio o el mes del trabajo.")
    if proyecto.fecha_inicio and proyecto.fecha_fin and proyecto.fecha_fin < proyecto.fecha_inicio:
        raise ErrorProyecto("La fecha final no puede ser antes de la inicial.")

    viene_de_cotizacion = proyecto.cotizacion_id is not None
    if viene_de_cotizacion and (desglose is not None or "valor_neto" in datos):
        raise ErrorProyecto(
            "El valor y el desglose de este proyecto vienen de su cotización aprobada. Para cambiarlos, use "
            "«Ajustar» en la cotización: se crea una nueva versión y, al aprobarla, el proyecto se actualiza."
        )
    if not viene_de_cotizacion:
        if desglose:
            proyecto.valor_neto = sum((d["valor"] for d in desglose), CERO)
        elif "valor_neto" in datos:
            proyecto.valor_neto = datos["valor_neto"]
    proyecto.actualizado_por = usuario
    proyecto.save()

    if desglose is not None and not viene_de_cotizacion:
        _guardar_desglose(proyecto, {d["categoria"].pk: d["valor"] for d in desglose}, usuario)
    if agendar:
        agendar_rango(proyecto, usuario=usuario, **agendar)
    return proyecto


# --- Estados (E3-4, D-20) ----------------------------------------------------------------------------------------

EP = Proyecto.Estado

# acción → (estados desde los que se permite, estado destino)
TRANSICIONES: dict[str, tuple[set[str], str]] = {
    "iniciar": ({EP.PROGRAMADO}, EP.EN_CURSO),
    "realizar": ({EP.PROGRAMADO, EP.EN_CURSO}, EP.REALIZADO),
    "cancelar": ({EP.PROGRAMADO, EP.EN_CURSO}, EP.CANCELADO),
    # Para corregir un clic equivocado: vuelve a programado.
    "reabrir": ({EP.EN_CURSO, EP.REALIZADO, EP.CANCELADO}, EP.PROGRAMADO),
}

# Validaciones de otros módulos antes de cancelar (p. ej. facturación: no cancelar un trabajo con facturas vigentes).
# Firma: funcion(proyecto) -> None; lanza ErrorProyecto.
_AL_CANCELAR: list = []


def registrar_al_cancelar(funcion):
    if funcion not in _AL_CANCELAR:
        _AL_CANCELAR.append(funcion)
    return funcion


@transaction.atomic
def cambiar_estado(proyecto: Proyecto, accion: str, usuario) -> Proyecto:
    """Programado → en curso → realizado; programado o en curso → cancelado; y «reabrir» para corregir (D-20)."""
    if accion not in TRANSICIONES:
        raise ErrorProyecto(f"Acción desconocida: {accion}.")
    proyecto = Proyecto.objects.select_for_update().get(pk=proyecto.pk)
    origenes, destino = TRANSICIONES[accion]
    if proyecto.estado not in origenes:
        raise ErrorProyecto(
            f"Este trabajo está {proyecto.get_estado_display().lower()}: no se puede pasar a "
            f"{EP(destino).label.lower()}."
        )
    if accion == "cancelar":
        for validar in _AL_CANCELAR:
            validar(proyecto)
    proyecto.estado = destino
    proyecto.actualizado_por = usuario
    proyecto.save(update_fields=["estado", "actualizado_por", "actualizado_en"])
    return proyecto


# --- Programación (E3-3) -----------------------------------------------------------------------------------------


@transaction.atomic
def agendar_rango(
    proyecto: Proyecto,
    desde: datetime.date,
    hasta: datetime.date,
    usuario,
    descripcion: str = "",
    hora_inicio: datetime.time | None = None,
    hora_fin: datetime.time | None = None,
    lugar: str = "",
) -> list[Programacion]:
    """Agenda un día por cada fecha entre `desde` y `hasta` (incluidas). Las fechas ya agendadas se saltan."""
    if hasta < desde:
        raise ErrorProyecto("La fecha final no puede ser antes de la inicial.")
    total = (hasta - desde).days + 1
    if total > MAX_DIAS_AGENDAR:
        raise ErrorProyecto(f"Máximo {MAX_DIAS_AGENDAR} días de una vez.")
    ya = set(proyecto.programacion.filter(activo=True, fecha__range=(desde, hasta)).values_list("fecha", flat=True))
    nuevos = [
        Programacion(
            proyecto=proyecto,
            fecha=desde + datetime.timedelta(days=n),
            descripcion=descripcion,
            lugar=lugar,
            hora_inicio=hora_inicio,
            hora_fin=hora_fin,
            creado_por=usuario,
            actualizado_por=usuario,
        )
        for n in range(total)
        if desde + datetime.timedelta(days=n) not in ya
    ]
    return Programacion.objects.bulk_create(nuevos)
