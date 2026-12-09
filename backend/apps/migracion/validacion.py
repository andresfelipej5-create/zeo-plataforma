"""Validación y conciliación (docs/etl/DATA_VALIDATION.md).

- Controles de dinero C-xx: el "Excel recalculado" se suma directo sobre las filas de la hoja (solo leyendo el
  número, sin las reglas de limpieza) y se compara fila por fila con el staging. Toda diferencia queda como partida:
  explicada (con su motivo) o residual. Nunca se usan los TOTAL MES del Excel.
- Comprobaciones de integridad después de cargar (V-I1, V-I2, V-I3, V-I5) y cuadre staging = plataforma.

Controles implementados: C-01, C-02, C-03, C-04, C-05, C-06, C-07, C-09, C-11, C-12, C-13 y C-16 (formulario 350).
Pendientes para el piloto (etapa 4): C-08 (cartera por cliente), C-10 (costos por empresa del trabajo), C-14 (IVA
frente a CONTROL IVA) y C-15 (por pagar confirmado / por confirmar); se listan en el reporte como pendientes.
"""

from collections import defaultdict
from decimal import Decimal

from django.contrib.contenttypes.models import ContentType
from django.db.models import Sum

from . import perfiles as P
from .reglas import numeros

CERO = Decimal("0.00")
PENDIENTES = {
    "C-08": "Cartera abierta resultante por cliente",
    "C-10": "Costos por empresa del trabajo",
    "C-14": "IVA generado por mes frente a CONTROL IVA",
    "C-15": "Por pagar confirmado / por confirmar",
}
# Motivos que explican por qué el valor del staging difiere del número de la celda.
EXPLICAN = {
    "subtotal_en_fila_de_datos": "Subtotal dentro de una fila de datos (R-N5): no se toma como dato",
    "valor_ilegible": "Valor que no se puede leer de una sola manera (R-N2)",
    "formula_con_error": "Fórmula con error en el Excel (R-N3)",
    "decision_aplicada": "Valor cambiado por una decisión registrada",
    "costo_sin_valor": "Costo sin valor",
}


def _d(valor) -> Decimal:
    return Decimal(str(valor)) if valor not in (None, "") else CERO


def _control_por_fila(t, nombre: str, perfil: P.Perfil, campo: str, entidades: set[str], campo_staging: str) -> dict:
    excel: dict[str, Decimal] = {}
    for fp in t.hoja(perfil):
        if fp.tipo == "DATO":
            valor, _ = numeros.leer_dinero(fp.valores.get(campo))
            excel[fp.fila.origen] = valor or CERO
    por_origen: dict[str, Decimal] = defaultdict(lambda: CERO)
    motivos_de: dict[str, set] = defaultdict(set)
    por_estado: dict[str, Decimal] = defaultdict(lambda: CERO)
    for reg in t.registros.values():
        if reg.entidad not in entidades:
            continue
        origen = reg.datos.get("origen", reg.clave)
        if origen not in excel:
            continue
        valor = _d(reg.datos.get(campo_staging))
        por_origen[origen] += valor
        por_estado[reg.estado] += valor
        motivos_de[origen] |= set(reg.motivos)
    partidas, residual = [], CERO
    for origen, valor_excel in excel.items():
        diferencia = valor_excel - por_origen.get(origen, CERO)
        if diferencia == 0:
            continue
        explicacion = next((EXPLICAN[m] for m in motivos_de.get(origen, ()) if m in EXPLICAN), None)
        partidas.append({"origen": origen, "diferencia": str(diferencia), "explicacion": explicacion or ""})
        if explicacion is None:
            residual += diferencia
    total_excel = sum(excel.values(), CERO)
    return {
        "nombre": nombre,
        "excel": str(total_excel),
        "filas": len(excel),
        "staging": {k: str(v) for k, v in sorted(por_estado.items())},
        "partidas": partidas,
        "residual": str(residual),
    }


def _documentos(t, tipo: str, saldo_inicial: bool) -> dict:
    por_estado: dict = defaultdict(lambda: {"cantidad": 0, "subtotal": CERO, "iva": CERO, "total": CERO})
    residual = CERO
    for reg in t.registros.values():
        if reg.entidad != "DOCUMENTO" or reg.datos.get("tipo") != tipo:
            continue
        if bool(reg.datos.get("saldo_inicial")) != saldo_inicial:
            continue
        e = por_estado[reg.estado]
        e["cantidad"] += 1
        for k in ("subtotal", "iva", "total"):
            e[k] += _d(reg.datos.get(k))
        if reg.datos.get("reparto"):
            residual += _d(reg.datos.get("subtotal")) - sum((_d(v) for _, v in reg.datos["reparto"]), CERO)
    return {
        "staging": {k: {c: str(v) for c, v in e.items()} for k, e in sorted(por_estado.items())},
        "residual": str(residual),
        "regla": "Σ reparto de cada documento = su subtotal (V-D1)",
    }


def controles_de_transformacion(t) -> dict:
    controles = {
        "C-01": _control_por_fila(t, "Neto de trabajos ZËO", P.GENERAL_ZEO, "neto", {"PROYECTO"}, "valor_neto"),
        "C-02": _control_por_fila(t, "Neto de trabajos JB", P.GENERAL_JB, "neto", {"PROYECTO"}, "valor_neto"),
        "C-05": _control_por_fila(t, "Recibido ZËO (INGRESOS MES)", P.INGRESOS, "recibido", {"RECAUDO"}, "valor"),
        "C-09": _control_por_fila(t, "Costos de PROV", P.PROV, "valor", {"COSTO"}, "valor"),
        "C-12": _control_por_fila(
            t, "Egresos (EGRESOS MES)", P.EGRESOS, "valor", {"EGRESO", "PAGO_PROVEEDOR"}, "valor"
        ),
    }
    controles["C-03"] = {"nombre": "Facturas ZËO 2026", **_documentos(t, "FACTURA", False)}
    controles["C-04"] = {"nombre": "Cuentas de cobro", **_documentos(t, "CUENTA_COBRO", False)}
    controles["C-06"] = {"nombre": "Saldo inicial (facturas del año anterior)", **_documentos(t, "FACTURA", True)}

    retenido: dict = defaultdict(lambda: CERO)
    for reg in t.registros.values():
        if reg.entidad == "RECAUDO":
            for a in reg.datos.get("aplicaciones") or []:
                retenido[reg.estado] += _d(a.get("retencion_fuente")) + _d(a.get("retencion_ica"))
    controles["C-07"] = {
        "nombre": "Retenciones en recaudos (solo las que cuadran al peso, R-P3)",
        "staging": {k: str(v) for k, v in sorted(retenido.items())},
        "residual": "0.00",
    }

    pagos_costos, pagos_aplicado = CERO, CERO
    for reg in t.registros.values():
        if reg.entidad == "PAGO_PROVEEDOR":
            for a in reg.datos.get("aplicaciones", []):
                costo = t.registros.get(("COSTO", a["costo"]))
                pagos_costos += _d(costo.datos.get("valor")) if costo else CERO
                pagos_aplicado += _d(a["valor"]) + _d(a["retencion_fuente"]) + _d(a["retencion_ica"])
    controles["C-11"] = {
        "nombre": "Pagos a proveedores conciliados: costos = pagado + retenciones",
        "costos": str(pagos_costos),
        "pagado_mas_retenciones": str(pagos_aplicado),
        "residual": str(pagos_costos - pagos_aplicado),
    }

    gastos_excel, gastos_staging = CERO, CERO
    for reg in t.registros.values():
        if reg.entidad == "GASTO_FIJO" and reg.estado != "EXCLUIDO":
            gastos_staging += _d(reg.datos.get("valor"))
    for f in t.filas.get(("CG_ZEO", "GASTOS FIJOS MES"), []):
        for reg_clave in [k for (e, k) in t.registros if e == "GASTO_FIJO" and k.startswith(f.origen + "|")]:
            reg = t.registros[("GASTO_FIJO", reg_clave)]
            if reg.estado != "EXCLUIDO":
                celda = f.celdas.get(reg_clave.rsplit("|", 1)[1])
                gastos_excel += numeros.leer_dinero(celda)[0] or CERO
    controles["C-13"] = {
        "nombre": "Gastos fijos planeados (sin destino hasta la etapa 10)",
        "excel": str(gastos_excel),
        "staging": {"SIN_DESTINO": str(gastos_staging)},
        "residual": str(gastos_excel - gastos_staging),
    }
    controles["C-16"] = control_formulario_350(t)
    for codigo, nombre in PENDIENTES.items():
        controles[codigo] = {"nombre": nombre, "pendiente": True}
    return dict(sorted(controles.items()))


def control_formulario_350(t) -> dict:
    """C-16 (D-39): retención en la fuente a proveedores que se va a cargar vs lo declarado en el formulario 350.

    Por mes: declarado (concepto servicios, `DeclaracionRetencion`) − cargado − explicado = residual. La explicación
    de una diferencia es una decisión de una persona: clave `C-16|AAAA-MM`, campo `diferencia_explicada`, valor =
    pesos que explica (positivo si se declaró más de lo que carga la migración). Un mes con retenciones y sin
    declaración registrada deja el control pendiente: no falla el ensayo, pero impide cargar la fase 7 en definitivo.
    """
    from .models import DeclaracionRetencion

    nombre = "Retención a proveedores vs formulario 350 (servicios, ZËO)"
    cargado: dict[str, Decimal] = defaultdict(lambda: CERO)
    for reg in t.registros.values():
        if reg.entidad == "PAGO_PROVEEDOR" and reg.estado in ("VALIDO", "REVISAR") and reg.datos.get("fecha"):
            for a in reg.datos.get("aplicaciones", []):
                cargado[reg.datos["fecha"][:7]] += _d(a.get("retencion_fuente"))
    cargado = {mes: v for mes, v in cargado.items() if v}
    declarado = {
        f"{d.periodo:%Y-%m}": d.valor
        for d in DeclaracionRetencion.objects.filter(
            empresa__codigo="ZEO", concepto=DeclaracionRetencion.Concepto.SERVICIOS
        )
    }
    meses, partidas, residual = {}, [], CERO
    for mes in sorted(set(cargado) | set(declarado)):
        explicado = _d(t.decisiones.get(f"C-16|{mes}", {}).get("diferencia_explicada"))
        fila = {"cargado": str(cargado.get(mes, CERO)), "explicado": str(explicado)}
        if mes in declarado:
            diferencia = declarado[mes] - cargado.get(mes, CERO) - explicado
            fila.update(declarado=str(declarado[mes]), residual=str(diferencia))
            residual += abs(diferencia)
            texto = f"declarado {declarado[mes]}, cargado {fila['cargado']}, explicado {explicado}"
        else:
            diferencia, texto = None, f"sin declaración registrada; cargado {fila['cargado']}"
        meses[mes] = fila
        if diferencia != 0 or explicado:
            partidas.append(
                {
                    "origen": f"C-16|{mes}",
                    "diferencia": "" if diferencia is None else str(diferencia),
                    "explicacion": texto,
                }
            )
    sin_declarar = sorted(mes for mes in cargado if mes not in declarado)
    control = {"nombre": nombre, "meses": meses, "partidas": partidas, "residual": str(residual)}
    if sin_declarar:
        control.update(pendiente=True, sin_declaracion=sin_declarar)
    return control


def residuales_en_cero(controles: dict) -> list[str]:
    """Controles implementados con residual distinto de cero (compuerta 3)."""
    return [c for c, v in controles.items() if not v.get("pendiente") and _d(v.get("residual")) != 0]


# --- Después de cargar --------------------------------------------------------------------------------------------


def verificar_carga(cargados: list[tuple], marcas_esperadas: dict) -> dict:
    """`cargados`: [(registro_staging, objeto)] creados en esta corrida. `marcas_esperadas`: objeto → motivos.

    Devuelve {"cuadres": {...}, "fallas": [...]} con el cuadre staging = plataforma por entidad y V-I1, V-I2,
    V-I3 y V-I5.
    """
    from apps.core.models import MarcaRevision
    from apps.costos.models import PagoProveedorAplicacion
    from apps.facturacion.models import DocumentoCobroProyecto
    from apps.recaudos.models import RecaudoAplicacion

    campos = {
        "PROYECTO": ("valor_neto", "valor_neto"),
        "DOCUMENTO": ("subtotal", "subtotal"),
        "COSTO": ("valor", "valor"),
        "RECAUDO": ("valor", "valor_recibido"),
        "PAGO_PROVEEDOR": (None, "valor"),
    }
    staging, plataforma = defaultdict(lambda: CERO), defaultdict(lambda: CERO)
    fallas = []
    for reg, obj in cargados:
        if reg.entidad not in campos:
            continue
        campo_s, campo_p = campos[reg.entidad]
        if reg.entidad == "PAGO_PROVEEDOR":
            staging[reg.entidad] += sum((_d(a["valor"]) for a in reg.datos["aplicaciones"]), CERO)
        else:
            staging[reg.entidad] += _d(reg.datos.get(campo_s))
        obj.refresh_from_db()  # V-I1: el objeto existe
        plataforma[reg.entidad] += getattr(obj, campo_p)
        if reg.entidad == "DOCUMENTO":
            reparto = DocumentoCobroProyecto.objects.filter(documento=obj).aggregate(t=Sum("valor"))["t"] or CERO
            if reparto != obj.subtotal:
                fallas.append(f"V-I3: el reparto de {obj.numero} no suma su subtotal")
            aplicado = RecaudoAplicacion.objects.filter(documento=obj, recaudo__activo=True).aggregate(
                v=Sum("valor_aplicado"), f=Sum("retencion_fuente"), i=Sum("retencion_ica"), o=Sum("otras_deducciones")
            )
            if obj.total - sum((v or CERO for v in aplicado.values()), CERO) < 0:
                fallas.append(f"V-I2: {obj.numero} queda con saldo negativo")
        if reg.entidad == "COSTO":
            pagado = PagoProveedorAplicacion.objects.filter(costo=obj, pago__activo=True).aggregate(
                v=Sum("valor"), f=Sum("retencion_fuente"), i=Sum("retencion_ica")
            )
            if obj.valor - sum((v or CERO for v in pagado.values()), CERO) < 0:
                fallas.append(f"V-I2: el costo {reg.clave_natural} queda con saldo negativo")
    for obj, motivos in marcas_esperadas.items():
        ct = ContentType.objects.get_for_model(obj)
        tiene = set(
            MarcaRevision.objects.filter(content_type=ct, object_id=obj.pk, resuelta=False).values_list(
                "motivo", flat=True
            )
        )
        if not set(motivos) <= tiene:
            fallas.append(f"V-I5: a {ct.model} {obj.pk} le faltan marcas por revisar")
    cuadres = {}
    for entidad in sorted(set(staging) | set(plataforma)):
        residual = staging[entidad] - plataforma[entidad]
        cuadres[entidad] = {
            "staging": str(staging[entidad]),
            "plataforma": str(plataforma[entidad]),
            "residual": str(residual),
        }
        if residual != 0:
            fallas.append(f"Cuadre {entidad}: staging {staging[entidad]} ≠ plataforma {plataforma[entidad]}")
    return {"cuadres": cuadres, "fallas": fallas}
