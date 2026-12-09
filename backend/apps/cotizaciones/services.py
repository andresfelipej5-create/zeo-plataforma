"""Reglas de negocio de las cotizaciones: cálculo de totales, consecutivo, estados, duplicado y versiones (D-32).

Todo cálculo de dinero usa Decimal y se redondea a centavos con ROUND_HALF_UP (como Excel).
Total de cada ítem = cantidad × valor unitario + cantidad × valor unitario × 50 % × días de viaje (D-31).
Los días normales son informativos para el cliente (duración del trabajo) y NO multiplican el valor (T-27).

Las reglas que dependen de preguntas abiertas están aisladas en su propia función con un TODO(P-xx):
  - P-08: fórmula de "sumar retenciones"            → `retenciones_sumadas()`
  - P-09: formato del consecutivo                    → `prefijo_numero()`
Ver docs/DECISIONS.md. Cambiar la regla allí y en su prueba, no en otro lugar.
"""

import datetime
import re
from collections.abc import Callable
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.db.models import Max, Q

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import parametro_vigente
from apps.core.models import Empresa

from .models import Cotizacion, CotizacionItem

CERO = Decimal("0")
CENTAVO = Decimal("0.01")

# Fracción de la tarifa que se cobra por cada día de viaje (D-31, respuesta del cliente a P-11). Un solo lugar.
FACTOR_DIA_VIAJE = Decimal("0.5")

# Texto inicial de condiciones, tomado del pie de 'Ejemplo Cotizacion.xlsx' (BUSINESS_PROCESSES.md P1). Editable.
# Coincide con el cálculo: el día de viaje se cobra al 50 % (D-31, resuelve P-32).
# La forma de pago y la validez NO van aquí: salen de `plazo_pago_dias` y `validez_dias` (así no se contradicen).
CONDICIONES_POR_DEFECTO = "Jornada de 12 horas. Hora extra: 10 % del valor del día.\nDía de viaje: 50 % de la tarifa."


class ErrorCotizacion(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


def redondear(valor: Decimal) -> Decimal:
    return valor.quantize(CENTAVO, rounding=ROUND_HALF_UP)


# --- Reglas aisladas por preguntas abiertas ---------------------------------------------------------------------


def retenciones_sumadas(subtotal: Decimal, pct_rte_fte: Decimal, pct_rte_ica: Decimal) -> tuple[Decimal, Decimal]:
    """(rte_fte, rte_ica) que se SUMAN al subtotal cuando el cliente pide "que le llegue el neto".

    Reproduce la fórmula de 'Ejemplo Cotizacion.xlsx': cada retención = % × subtotal.
    TODO(P-08): en el Excel de control de ZËO el neto suele ser desglose ÷ 0,95. Confirmar cuál es la correcta.
    """
    return redondear(subtotal * pct_rte_fte), redondear(subtotal * pct_rte_ica)


def prefijo_numero(empresa: Empresa, fecha: datetime.date) -> str:
    """Parte fija del consecutivo: consecutivo propio por empresa y año.

    TODO(P-09): formato PROVISIONAL 'ZEO-2026-0001'. El ejemplo del Excel es '021126-0001'; falta saber qué
    significa cada parte para adoptarlo.
    """
    return f"{empresa.codigo}-{fecha.year}-"


# --- Cálculo -----------------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class LineaCalculo:
    cantidad: Decimal
    dias: Decimal
    dias_viaje: Decimal
    valor_unitario: Decimal
    costo_unitario_estimado: Decimal | None = None
    fuente: str = ""


@dataclass(frozen=True)
class Totales:
    pct_iva: Decimal
    pct_rte_fte: Decimal
    pct_rte_ica: Decimal
    subtotal: Decimal
    valor_rte_fte: Decimal
    valor_rte_ica: Decimal
    total_antes_iva: Decimal
    valor_iva: Decimal
    total: Decimal
    totales_items: tuple[Decimal, ...]
    costos_items: tuple[Decimal | None, ...]
    costo_estimado: Decimal
    margen_esperado: Decimal
    items_sin_costo: int


def total_item(linea: LineaCalculo) -> Decimal:
    """Cantidad × valor unitario, más el día de viaje: cantidad × valor unitario × 50 % × días de viaje (D-31).

    Los días normales son informativos y no entran en el cálculo (T-27).
    """
    base = linea.cantidad * linea.valor_unitario
    return redondear(base + base * FACTOR_DIA_VIAJE * linea.dias_viaje)


def costo_item(linea: LineaCalculo) -> Decimal | None:
    """Costo estimado: cantidad × costo unitario. Propio no genera costo (D-07); proveedor sin costo → None.

    El viaje del proveedor no se calcula aparte: si lo cobra, va dentro de su costo unitario (T-22).
    """
    if linea.fuente == CotizacionItem.Fuente.PROPIO:
        return CERO
    if linea.costo_unitario_estimado is None:
        return None
    return redondear(linea.cantidad * linea.costo_unitario_estimado)


def calcular_totales(
    empresa: Empresa, fecha: datetime.date, sumar_retenciones: bool, lineas: list[LineaCalculo]
) -> Totales:
    """Totales de una cotización. Los % salen de ParametroTributario vigente en `fecha` (CLAUDE.md §4.4).

    subtotal         = Σ total de cada ítem
    retenciones      = solo si `sumar_retenciones` (ver `retenciones_sumadas`, P-08); si no, 0
    total_antes_iva  = subtotal + retenciones
    IVA              = % IVA × total_antes_iva, solo si la empresa es responsable de IVA (JB → 0)
    total            = total_antes_iva + IVA
    """
    pct_rte_fte = parametro_vigente(ParametroTributario.Codigo.RTE_FTE, fecha).porcentaje
    pct_rte_ica = parametro_vigente(ParametroTributario.Codigo.RTE_ICA, fecha).porcentaje
    pct_iva = parametro_vigente(ParametroTributario.Codigo.IVA, fecha).porcentaje if empresa.responsable_iva else CERO

    totales_items = tuple(total_item(linea) for linea in lineas)
    subtotal = sum(totales_items, CERO)
    rte_fte, rte_ica = retenciones_sumadas(subtotal, pct_rte_fte, pct_rte_ica) if sumar_retenciones else (CERO, CERO)
    total_antes_iva = subtotal + rte_fte + rte_ica
    valor_iva = redondear(total_antes_iva * pct_iva)

    costos_items = tuple(costo_item(linea) for linea in lineas)
    costo_estimado = sum((c for c in costos_items if c is not None), CERO)
    return Totales(
        pct_iva=pct_iva,
        pct_rte_fte=pct_rte_fte,
        pct_rte_ica=pct_rte_ica,
        subtotal=subtotal,
        valor_rte_fte=rte_fte,
        valor_rte_ica=rte_ica,
        total_antes_iva=total_antes_iva,
        valor_iva=valor_iva,
        total=total_antes_iva + valor_iva,
        totales_items=totales_items,
        costos_items=costos_items,
        costo_estimado=costo_estimado,
        margen_esperado=subtotal - costo_estimado,
        items_sin_costo=sum(1 for c in costos_items if c is None),
    )


def linea_de_item(item: CotizacionItem) -> LineaCalculo:
    return LineaCalculo(
        cantidad=item.cantidad,
        dias=item.dias,
        dias_viaje=item.dias_viaje,
        valor_unitario=item.valor_unitario,
        costo_unitario_estimado=item.costo_unitario_estimado,
        fuente=item.fuente,
    )


# --- Consecutivo -------------------------------------------------------------------------------------------------


def siguiente_numero(empresa: Empresa, fecha: datetime.date) -> str:
    """Siguiente consecutivo de la empresa. Debe llamarse dentro de una transacción.

    Bloquea la fila de la empresa (`select_for_update`) para que dos cotizaciones simultáneas no tomen el mismo
    número. La base además lo impide con UNIQUE(empresa, numero).
    """
    Empresa.objects.select_for_update().get(pk=empresa.pk)
    return numero_sugerido(empresa, fecha)


def numero_sugerido(empresa: Empresa, fecha: datetime.date) -> str:
    """El número que tendría la próxima cotización (sin reservarlo). Para mostrarlo antes de guardar."""
    prefijo = prefijo_numero(empresa, fecha)
    usados = Cotizacion.objects.filter(empresa=empresa, numero__startswith=prefijo).values_list("numero", flat=True)
    ultimo = max((int(n[len(prefijo) :]) for n in usados if n[len(prefijo) :].isdigit()), default=0)
    return f"{prefijo}{ultimo + 1:04d}"


# --- Escritura ---------------------------------------------------------------------------------------------------

CAMPOS_ENCABEZADO = (
    "fecha",
    "cliente",
    "contacto",
    "referencia",
    "trabajo",
    "territorio",
    "tiempo",
    "medios",
    "concepto_general",
    "validez_dias",
    "plazo_pago_dias",
    "sumar_retenciones",
    "condiciones",
    "notas",
)
CAMPOS_ITEM = (
    "categoria",
    "descripcion",
    "cantidad",
    "dias",
    "dias_viaje",
    "valor_unitario",
    "fuente",
    "proveedor",
    "costo_unitario_estimado",
    "notas",
)


def _aplicar_totales(cotizacion: Cotizacion, items: list[CotizacionItem]) -> None:
    totales = calcular_totales(
        cotizacion.empresa, cotizacion.fecha, cotizacion.sumar_retenciones, [linea_de_item(i) for i in items]
    )
    for item, valor in zip(items, totales.totales_items, strict=True):
        item.valor_total = valor
    for campo in (
        "pct_iva",
        "pct_rte_fte",
        "pct_rte_ica",
        "subtotal",
        "valor_rte_fte",
        "valor_rte_ica",
        "total_antes_iva",
        "valor_iva",
        "total",
    ):
        setattr(cotizacion, campo, getattr(totales, campo))


@transaction.atomic
def guardar_cotizacion(
    *,
    datos: dict,
    items: list[dict],
    usuario,
    cotizacion: Cotizacion | None = None,
    empresa: Empresa | None = None,
    version_anterior: Cotizacion | None = None,
) -> Cotizacion:
    """Crea (con `empresa`) o actualiza un BORRADOR con sus ítems. Los totales los calcula el servidor siempre.

    Los ítems se reemplazan completos: en un borrador las líneas son parte de la edición, no registros aparte.
    Con `version_anterior` (solo lo usa `ajustar`, D-32) la nueva toma el número de la familia con sufijo `-vN`.
    """
    if cotizacion is None:
        if empresa is None:
            raise ErrorCotizacion("Indique la empresa que cotiza.")
        cotizacion = Cotizacion(empresa=empresa, creado_por=usuario)
        if version_anterior is not None:
            cotizacion.version = siguiente_version(version_anterior)
            cotizacion.numero = f"{numero_base(version_anterior.numero)}-v{cotizacion.version}"
            cotizacion.version_anterior = version_anterior
        else:
            cotizacion.numero = siguiente_numero(empresa, datos.get("fecha") or datetime.date.today())
    else:
        cotizacion = Cotizacion.objects.select_for_update().get(pk=cotizacion.pk)
        if cotizacion.estado != Cotizacion.Estado.BORRADOR:
            estado = cotizacion.get_estado_display().lower()
            raise ErrorCotizacion(f"Solo se puede editar una cotización en borrador (esta está {estado}).")

    for campo in CAMPOS_ENCABEZADO:
        if campo in datos:
            setattr(cotizacion, campo, datos[campo])
    cotizacion.actualizado_por = usuario

    # Los campos que no vienen toman el valor por defecto del modelo (p. ej. dias=1, dias_viaje=0).
    nuevos = [
        CotizacionItem(orden=i, creado_por=usuario, actualizado_por=usuario, **{c: d[c] for c in CAMPOS_ITEM if c in d})
        for i, d in enumerate(items)
    ]
    for item in nuevos:
        item.fuente = item.fuente or ""
        item.notas = item.notas or ""
    _aplicar_totales(cotizacion, nuevos)
    cotizacion.save()

    cotizacion.items.all().delete()
    for item in nuevos:
        item.cotizacion = cotizacion
    CotizacionItem.objects.bulk_create(nuevos)
    return cotizacion


# --- Estados -----------------------------------------------------------------------------------------------------

E = Cotizacion.Estado

# acción → (estados desde los que se permite, estado destino)
TRANSICIONES: dict[str, tuple[set[str], str]] = {
    "enviar": ({E.BORRADOR}, E.ENVIADA),
    "aprobar": ({E.BORRADOR, E.ENVIADA}, E.APROBADA),
    "rechazar": ({E.BORRADOR, E.ENVIADA}, E.RECHAZADA),
    # Una aprobada no se anula: ya tiene proyecto (E3-1). Para cambiarla se crea otra versión con `ajustar` (D-32);
    # la aprobada pasa a REEMPLAZADA solo cuando se aprueba la nueva (no hay acción para hacerlo a mano).
    "anular": ({E.BORRADOR, E.ENVIADA, E.RECHAZADA}, E.ANULADA),
}
ABIERTAS = {E.BORRADOR, E.ENVIADA}


# Acciones que otros módulos registran para ejecutarse AL APROBAR, dentro de la misma transacción.
# Así `proyectos` crea el proyecto sin que `cotizaciones` dependa de él (CLAUDE.md §3: dependencias en un sentido).
# Firma: funcion(cotizacion, usuario, datos_aprobacion: dict) -> None. Si lanza un error, la aprobación se deshace.
_AL_APROBAR: list[Callable[[Cotizacion, object, dict], None]] = []


def registrar_al_aprobar(funcion):
    """Decorador: `funcion` se ejecuta cada vez que se aprueba una cotización (una sola vez por función)."""
    if funcion not in _AL_APROBAR:
        _AL_APROBAR.append(funcion)
    return funcion


@transaction.atomic
def cambiar_estado(
    cotizacion: Cotizacion,
    accion: str,
    usuario,
    fecha: datetime.date | None = None,
    datos_aprobacion: dict | None = None,
) -> Cotizacion:
    """Aplica una acción de estado validando la transición. Aprobar dos veces falla.

    Al aprobar se ejecutan las acciones registradas con `registrar_al_aprobar` (p. ej. crear el proyecto, E3-1),
    con `datos_aprobacion` (p. ej. fecha de inicio del trabajo).
    """
    if accion not in TRANSICIONES:
        raise ErrorCotizacion(f"Acción desconocida: {accion}.")
    cotizacion = Cotizacion.objects.select_for_update().get(pk=cotizacion.pk)
    origenes, destino = TRANSICIONES[accion]
    if cotizacion.estado not in origenes:
        raise ErrorCotizacion(f"No se puede {accion} una cotización {cotizacion.get_estado_display().lower()}.")
    if accion in {"enviar", "aprobar"} and not cotizacion.items.exists():
        raise ErrorCotizacion("Agregue al menos un ítem antes de enviarla o aprobarla.")

    if accion == "aprobar" and cotizacion.version_anterior_id:
        _reemplazar_anterior(cotizacion, usuario)
    cotizacion.estado = destino
    if accion == "aprobar":
        cotizacion.fecha_aprobacion = fecha or datetime.date.today()
    cotizacion.actualizado_por = usuario
    cotizacion.save(update_fields=["estado", "fecha_aprobacion", "actualizado_por", "actualizado_en"])
    if accion == "aprobar":
        for funcion in _AL_APROBAR:
            funcion(cotizacion, usuario, datos_aprobacion or {})
    return cotizacion


def _reemplazar_anterior(cotizacion: Cotizacion, usuario) -> None:
    """Al aprobar una versión nueva, la aprobada que ajusta queda REEMPLAZADA (D-32). Misma transacción."""
    anterior = Cotizacion.objects.select_for_update().get(pk=cotizacion.version_anterior_id)
    if anterior.estado != E.APROBADA:
        raise ErrorCotizacion(
            f"La versión que esta ajusta ({anterior.numero}) ya no está aprobada: no se puede aprobar esta."
        )
    anterior.estado = E.REEMPLAZADA
    anterior.actualizado_por = usuario
    anterior.save(update_fields=["estado", "actualizado_por", "actualizado_en"])


# --- Versiones (D-32) ----------------------------------------------------------------------------------------------


def numero_base(numero: str) -> str:
    """'ZEO-2026-0007-v3' → 'ZEO-2026-0007'. El número de la familia sin el sufijo de versión."""
    return re.sub(r"-v\d+$", "", numero)


def familia(cotizacion: Cotizacion):
    """Todas las versiones de una cotización: mismo número base en la misma empresa."""
    base = numero_base(cotizacion.numero)
    return Cotizacion.objects.filter(empresa=cotizacion.empresa_id).filter(
        Q(numero=base) | Q(numero__regex=rf"^{re.escape(base)}-v[0-9]+$")
    )


def siguiente_version(cotizacion: Cotizacion) -> int:
    return (familia(cotizacion).aggregate(m=Max("version"))["m"] or 1) + 1


@transaction.atomic
def ajustar(cotizacion: Cotizacion, usuario, fecha: datetime.date | None = None) -> Cotizacion:
    """Crea una nueva versión en BORRADOR de una cotización APROBADA, con los mismos datos e ítems (D-32).

    La aprobada no cambia hasta que se apruebe la nueva: entonces queda REEMPLAZADA y el proyecto toma el valor y el
    desglose nuevos. Solo puede haber una versión abierta (borrador o enviada) a la vez.
    """
    cotizacion = Cotizacion.objects.select_for_update().get(pk=cotizacion.pk)
    if cotizacion.estado != E.APROBADA:
        raise ErrorCotizacion("Solo se ajusta una cotización aprobada. Si no está aprobada, edítela o duplíquela.")
    abierta = familia(cotizacion).filter(estado__in=ABIERTAS).first()
    if abierta:
        raise ErrorCotizacion(
            f"Ya hay una versión en curso ({abierta.numero}, {abierta.get_estado_display().lower()}). "
            "Termine esa (apruébela, recházela o anúlela) antes de crear otra."
        )
    datos = {campo: getattr(cotizacion, campo) for campo in CAMPOS_ENCABEZADO}
    datos["fecha"] = fecha or datetime.date.today()
    items = [{c: getattr(item, c) for c in CAMPOS_ITEM} for item in cotizacion.items.all()]
    return guardar_cotizacion(
        datos=datos, items=items, usuario=usuario, empresa=cotizacion.empresa, version_anterior=cotizacion
    )


@transaction.atomic
def duplicar(cotizacion: Cotizacion, usuario, fecha: datetime.date | None = None) -> Cotizacion:
    """Crea un BORRADOR nuevo con el mismo encabezado e ítems, con fecha de hoy y % vigentes hoy (E2-5)."""
    datos = {campo: getattr(cotizacion, campo) for campo in CAMPOS_ENCABEZADO}
    datos["fecha"] = fecha or datetime.date.today()
    items = [{c: getattr(item, c) for c in CAMPOS_ITEM} for item in cotizacion.items.all()]
    return guardar_cotizacion(datos=datos, items=items, usuario=usuario, empresa=cotizacion.empresa)
