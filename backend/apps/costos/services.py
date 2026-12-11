"""Reglas de negocio de costos y pagos a proveedores (E4-1, E4-2). Ver BUSINESS_PROCESSES.md P4.

- Un costo es lo que se le debe a un proveedor por un proyecto y un concepto. Su empresa es la que paga (B-5): por
  defecto la del proyecto; puede ser la otra (ZËO paga costos de trabajos de JB, D-13).
- Un pago a proveedor cubre uno o varios costos del mismo proveedor y de la misma empresa. El valor del pago lo
  calcula el sistema: es la suma del dinero aplicado a cada costo (RF-04, la persona no digita totales).
- Al pagar, ZËO puede practicarle retenciones al proveedor (B-4): bajan el saldo del costo pero no son dinero que
  salió, así que no suman al valor del pago.
- Ninguna aplicación (dinero + retenciones) puede pasar el saldo del costo (se bloquean con `select_for_update`).
- Nada se borra: un costo o un pago registrado por error se anula (`activo=False`). Anular un pago devuelve los
  saldos; un costo con pagos no se anula hasta anular el pago.
"""

import datetime
from decimal import Decimal

from django.db import transaction

from apps.core import revision
from apps.core.formato import pesos
from apps.cotizaciones.models import CotizacionItem
from apps.cotizaciones.services import costo_item, linea_de_item
from apps.proyectos.models import Proyecto

from .models import CostoProyecto, PagoProveedor, PagoProveedorAplicacion
from .selectors import pagado_de

CERO = Decimal("0.00")


class ErrorCosto(Exception):
    """Regla de negocio incumplida. El mensaje se muestra tal cual a la persona."""


# --- Costos (E4-1) -----------------------------------------------------------------------------------------------

CAMPOS_COSTO = (
    "proyecto",
    "proveedor",
    "categoria",
    "descripcion",
    "valor",
    "fecha",
    "numero_documento",
    "notas",
    "origen_importacion",
)


@transaction.atomic
def guardar_costo(
    *, datos: dict, usuario, costo: CostoProyecto | None = None, permitir_sin_proyecto: bool = False
) -> CostoProyecto:
    """Crea o edita un costo.

    Empresa (B-5): la que venga en `datos["empresa"]` (la que paga); si no viene, la del proyecto al crear o al
    cambiar de proyecto, y la que ya tenía al editar.
    Si el costo ya tiene pagos: no cambia de proyecto, de proveedor ni de empresa, y su valor no puede quedar por
    debajo de lo pagado (anular primero el pago).
    `permitir_sin_proyecto` solo lo usa la migración: costos del Excel que no se pudieron enlazar con un trabajo
    (R-L1, ambiguos o sin trabajo) se cargan sin proyecto, con la empresa explícita y marcados por revisar. La API
    no lo expone.
    """
    nuevo = costo is None
    if nuevo:
        costo = CostoProyecto(creado_por=usuario)
        pagado = CERO
    else:
        costo = CostoProyecto.objects.select_for_update().get(pk=costo.pk)
        if not costo.activo:
            raise ErrorCosto("Este costo está anulado y ya no se edita.")
        pagado = pagado_de(costo)

    if pagado > 0:
        if "proyecto" in datos and datos["proyecto"] != costo.proyecto:
            raise ErrorCosto("Este costo ya tiene pagos: no se cambia de proyecto. Anule primero el pago.")
        if "proveedor" in datos and datos["proveedor"] != costo.proveedor:
            raise ErrorCosto("Este costo ya tiene pagos: no se cambia de proveedor. Anule primero el pago.")
        if datos.get("empresa") is not None and datos["empresa"].pk != costo.empresa_id:
            raise ErrorCosto("Este costo ya tiene pagos: no se cambia la empresa que paga. Anule primero el pago.")
        if "valor" in datos and datos["valor"] < pagado:
            raise ErrorCosto(
                f"A este costo ya se le pagaron {pesos(pagado)}: el valor no puede ser menor. "
                "Si el valor real es menor, anule primero el pago."
            )

    proveedor = datos.get("proveedor")
    if proveedor is not None and not proveedor.activo and (nuevo or proveedor != costo.proveedor):
        raise ErrorCosto("Ese proveedor está desactivado.")

    proyecto_antes = None if nuevo else costo.proyecto_id
    for campo in CAMPOS_COSTO:
        if campo in datos:
            setattr(costo, campo, datos[campo])
    empresa = datos.get("empresa")
    if costo.proyecto is None and not (permitir_sin_proyecto and (empresa is not None or costo.empresa_id)):
        raise ErrorCosto("Indique el proyecto del costo.")
    if empresa is not None:
        if not empresa.activo:
            raise ErrorCosto("Esa empresa está desactivada.")
        costo.empresa = empresa
    elif costo.proyecto is not None and (nuevo or costo.proyecto_id != proyecto_antes):
        costo.empresa = costo.proyecto.empresa
    costo.actualizado_por = usuario
    costo.save()
    return costo


@transaction.atomic
def registrar_costos(*, proyecto: Proyecto, lineas: list[dict], usuario) -> list[CostoProyecto]:
    """Registra varios costos de un proyecto de una vez (p. ej. los sugeridos por la cotización)."""
    if not lineas:
        raise ErrorCosto("Elija al menos un costo.")
    return [guardar_costo(datos={**linea, "proyecto": proyecto}, usuario=usuario) for linea in lineas]


@transaction.atomic
def anular_costo(costo: CostoProyecto, usuario) -> CostoProyecto:
    costo = CostoProyecto.objects.select_for_update().get(pk=costo.pk)
    if not costo.activo:
        raise ErrorCosto("Este costo ya estaba anulado.")
    if pagado_de(costo) > 0:
        raise ErrorCosto("Este costo ya tiene pagos. Anule primero el pago y luego el costo.")
    costo.activo = False
    costo.actualizado_por = usuario
    costo.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    return costo


def sugerencias_de_cotizacion(proyecto: Proyecto) -> list[dict]:
    """Costos sugeridos a partir de la cotización aprobada del proyecto (RF-41).

    Una sugerencia por proveedor + concepto, con la suma de cantidad × costo unitario de sus ítems (la misma regla
    del costo estimado de la cotización). Los ítems de equipo propio no generan costo (D-07). Si un ítem con
    proveedor no tiene costo estimado, la sugerencia lo avisa (`items_sin_costo`) para que se escriba el valor.
    `ya_registrado`: el proyecto ya tiene un costo vigente de ese proveedor y concepto.
    """
    if proyecto.cotizacion_id is None:
        return []
    items = (
        proyecto.cotizacion.items.filter(fuente=CotizacionItem.Fuente.PROVEEDOR, proveedor__isnull=False)
        .select_related("proveedor", "categoria")
        .order_by("orden", "id")
    )
    grupos: dict[tuple[int, int], dict] = {}
    for item in items:
        clave = (item.proveedor_id, item.categoria_id)
        g = grupos.setdefault(
            clave,
            {
                "proveedor": item.proveedor_id,
                "proveedor_nombre": item.proveedor.nombre,
                "proveedor_activo": item.proveedor.activo,
                "categoria": item.categoria_id,
                "categoria_nombre": item.categoria.nombre,
                "descripciones": [],
                "valor": CERO,
                "items_sin_costo": 0,
            },
        )
        g["descripciones"].append(item.descripcion)
        costo = costo_item(linea_de_item(item))
        if costo is None:
            g["items_sin_costo"] += 1
        else:
            g["valor"] += costo
    registrados = set(proyecto.costos.filter(activo=True).values_list("proveedor_id", "categoria_id"))
    fecha = proyecto.fecha_inicio or datetime.date.today()
    return [
        {
            **{k: v for k, v in g.items() if k != "descripciones"},
            "descripcion": " · ".join(dict.fromkeys(g["descripciones"]))[:200],
            "fecha": fecha,
            "ya_registrado": clave in registrados,
        }
        for clave, g in grupos.items()
    ]


# --- Pagos a proveedores (E4-2) ----------------------------------------------------------------------------------


@transaction.atomic
def registrar_pago_proveedor(
    *,
    proveedor,
    fecha: datetime.date,
    aplicaciones: list[dict],
    usuario,
    cuenta=None,
    referencia: str = "",
    notas: str = "",
    origen_importacion: str = "",
) -> PagoProveedor:
    """Registra un pago que cubre uno o varios costos (`aplicaciones`: [{costo, valor, retencion_fuente?,
    retencion_ica?}]).

    El valor del pago = Σ dinero aplicado (sin las retenciones, B-4). Cada costo debe ser del proveedor, estar
    vigente y tener saldo para el dinero más las retenciones. Todos los costos deben ser de la misma empresa (el
    pago sale de una sola).
    """
    if not aplicaciones:
        raise ErrorCosto("Elija al menos un costo para pagar.")
    por_costo: dict[int, dict] = {}
    for a in aplicaciones:
        if a["valor"] <= 0:
            raise ErrorCosto("Cada valor a pagar debe ser mayor que cero.")
        fte, ica = a.get("retencion_fuente") or CERO, a.get("retencion_ica") or CERO
        if fte < 0 or ica < 0:
            raise ErrorCosto("Las retenciones no pueden ser negativas.")
        if a["costo"].pk in por_costo:
            raise ErrorCosto("Cada costo va una sola vez en el pago.")
        por_costo[a["costo"].pk] = {"valor": a["valor"], "retencion_fuente": fte, "retencion_ica": ica}
    if cuenta is not None and not cuenta.activo:
        raise ErrorCosto("Esa cuenta está desactivada.")

    # Bloquea los costos para que dos pagos al mismo tiempo no pasen el saldo.
    costos = {
        c.pk: c for c in CostoProyecto.objects.select_for_update().filter(pk__in=por_costo).select_related("proveedor")
    }
    empresas = {c.empresa_id for c in costos.values()}
    if len(empresas) > 1:
        raise ErrorCosto("Un pago sale de una sola empresa: registre aparte los costos de ZËO y los de JB.")
    for pk, partes in por_costo.items():
        costo = costos[pk]
        if costo.proveedor_id != proveedor.pk:
            raise ErrorCosto(f"El costo «{costo.descripcion or costo.pk}» es de otro proveedor.")
        if not costo.activo:
            raise ErrorCosto(f"El costo «{costo.descripcion or costo.pk}» está anulado.")
        saldo = costo.valor - pagado_de(costo)
        cubre = sum(partes.values(), CERO)
        if cubre > saldo:
            raise ErrorCosto(
                f"Al costo «{costo.descripcion or costo.pk}» le quedan {pesos(saldo)} por pagar; "
                f"no se le pueden aplicar {pesos(cubre)} (dinero + retenciones)."
            )

    pago = PagoProveedor.objects.create(
        empresa_id=empresas.pop(),
        proveedor=proveedor,
        fecha=fecha,
        valor=sum((p["valor"] for p in por_costo.values()), CERO),
        cuenta=cuenta,
        referencia=referencia,
        notas=notas,
        origen_importacion=origen_importacion,
        creado_por=usuario,
        actualizado_por=usuario,
    )
    PagoProveedorAplicacion.objects.bulk_create(
        PagoProveedorAplicacion(pago=pago, costo_id=pk, creado_por=usuario, actualizado_por=usuario, **partes)
        for pk, partes in por_costo.items()
    )
    # T-60: un costo "por confirmar" (B-9) que queda pagado del todo ya no está en duda: su marca se resuelve sola.
    for costo in costos.values():
        if costo.valor - pagado_de(costo) == 0:
            _resolver_por_confirmar(costo, usuario, f"Se registró su pago el {fecha:%d/%m/%Y}.")
    return pago


def _resolver_por_confirmar(costo: CostoProyecto, usuario, resolucion: str) -> int:
    """Resuelve las marcas "pagado según el Excel sin egreso" (B-9) pendientes del costo. Devuelve cuántas."""
    marcas = list(revision.pendientes(costo).filter(motivo=revision.PAGADO_SIN_EGRESO))
    for marca in marcas:
        revision.resolver(marca, usuario=usuario, resolucion=resolucion)
    return len(marcas)


@transaction.atomic
def confirmar_deuda(costo: CostoProyecto, usuario) -> CostoProyecto:
    """T-60: un costo "por confirmar" (B-9) que en realidad no se ha pagado: vuelve a lo que se debe."""
    costo = CostoProyecto.objects.select_for_update().get(pk=costo.pk)
    if not costo.activo:
        raise ErrorCosto("Este costo está anulado.")
    if not _resolver_por_confirmar(costo, usuario, "Se confirmó que no se ha pagado: vuelve a lo que se debe."):
        raise ErrorCosto("Este costo no estaba por confirmar.")
    return costo


@transaction.atomic
def anular_pago(pago: PagoProveedor, usuario) -> PagoProveedor:
    """Anula un pago: sus aplicaciones dejan de contar y los costos vuelven a tener saldo."""
    pago = PagoProveedor.objects.select_for_update().get(pk=pago.pk)
    if not pago.activo:
        raise ErrorCosto("Este pago ya estaba anulado.")
    pago.activo = False
    pago.actualizado_por = usuario
    pago.save(update_fields=["activo", "actualizado_por", "actualizado_en"])
    return pago
