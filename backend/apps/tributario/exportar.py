"""Excel del control tributario para compartir con el contador: una hoja por tema y, en cada fila, el documento de
origen (número de factura, recaudo, pago…) para rastrear cada valor. Respeta la empresa y el rango pedidos.

Los totales de cada hoja son fórmulas (SUMA) para que el contador pueda revisar y ajustar.
"""

import datetime
import io

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

from . import analisis, calculos, obligaciones, reglas

PESOS = '"$"#,##0;-"$"#,##0;"-"'
FECHA = "DD/MM/YYYY"
PORCENTAJE = "0.00%"
FUENTE = "Arial"
GRIS = PatternFill("solid", fgColor="EEEEEE")
TITULO = Font(name=FUENTE, bold=True, size=13)
NEGRITA = Font(name=FUENTE, bold=True)
NORMAL = Font(name=FUENTE)
NOTA = Font(name=FUENTE, italic=True, size=9, color="555555")


def _encabezado(ws, titulo: str, empresa, desde, hasta, hoy) -> int:
    ws["A1"] = titulo
    ws["A1"].font = TITULO
    nit = f"{empresa.numero_documento}-{empresa.digito_verificacion}" if empresa.numero_documento else "sin NIT"
    ws["A2"] = f"{empresa.nombre} · NIT {nit} · del {desde:%d/%m/%Y} al {hasta:%d/%m/%Y} · generado el {hoy:%d/%m/%Y}"
    ws["A2"].font = NOTA
    ws["A3"] = "Valores estimados por la plataforma con la información registrada: deben validarse con el contador."
    ws["A3"].font = NOTA
    return 5


def _tabla(ws, fila: int, columnas: list[tuple[str, str, str | None]], filas: list[dict], totales: tuple = ()) -> int:
    """columnas: (título, clave, formato). Devuelve la fila siguiente a la tabla."""
    for i, (titulo, _, _) in enumerate(columnas, 1):
        c = ws.cell(row=fila, column=i, value=titulo)
        c.font, c.fill = NEGRITA, GRIS
        c.alignment = Alignment(wrap_text=True, vertical="top")
    inicio = fila + 1
    for n, datos in enumerate(filas):
        for i, (_, clave, formato) in enumerate(columnas, 1):
            valor = datos.get(clave)
            c = ws.cell(row=inicio + n, column=i, value=valor)
            c.font = NORMAL
            if formato:
                c.number_format = formato
    fin = inicio + len(filas) - 1
    siguiente = inicio + len(filas)
    if totales and filas:
        ws.cell(row=siguiente, column=1, value="Total").font = NEGRITA
        for i, (_, clave, formato) in enumerate(columnas, 1):
            if clave in totales:
                letra = get_column_letter(i)
                c = ws.cell(row=siguiente, column=i, value=f"=SUM({letra}{inicio}:{letra}{fin})")
                c.font, c.number_format = NEGRITA, formato or PESOS
        siguiente += 1
    for i, (titulo, _, _) in enumerate(columnas, 1):
        ancho = max(12, min(40, len(titulo) + 4))
        ws.column_dimensions[get_column_letter(i)].width = max(
            ws.column_dimensions[get_column_letter(i)].width or 0, ancho
        )
    return siguiente + 1


def _hoja(wb, nombre, titulo, empresa, desde, hasta, hoy):
    ws = wb.create_sheet(nombre)
    return ws, _encabezado(ws, titulo, empresa, desde, hasta, hoy)


def _fraccion(filas, *claves):
    """Las tarifas llegan como fracción (Decimal): Excel las muestra con formato de porcentaje."""
    return filas


def libro(empresa, desde: datetime.date, hasta: datetime.date, hoy: datetime.date, usuario) -> bytes:
    wb = Workbook()
    resumen = wb.active
    resumen.title = "Resumen"
    fila = _encabezado(resumen, "Control tributario — resumen", empresa, desde, hasta, hoy)
    tab = analisis.tablero(empresa, desde, hasta, hoy, usuario)
    claves = tab["claves"]
    filas_resumen = [
        {"concepto": "Cuánto debo aproximadamente (obligaciones pendientes)", "valor": claves["debo"]},
        {"concepto": "Dinero reservado (registrado en la plataforma)", "valor": claves["reservado"]},
        {"concepto": "Reserva recomendada", "valor": claves["recomendado"]},
        {"concepto": "Diferencia pendiente por reservar", "valor": claves["diferencia"]},
    ] + [
        {"concepto": nombre, "valor": tab["indicadores"][k]["valor"]}
        for k, nombre in (
            ("ventas", "Ventas antes de IVA del rango"),
            ("iva_generado", "IVA generado"),
            ("iva_recaudado", "IVA recaudado"),
            ("iva_descontable", "IVA descontable validado"),
            ("iva_estimado", "IVA estimado del rango (generado − descontable validado − retenciones de IVA)"),
            ("retenciones_recibidas", "Retenciones a favor (te practicaron)"),
            ("retenciones_practicadas", "Retenciones practicadas a terceros"),
        )
    ]
    _tabla(resumen, fila, [("Concepto", "concepto", None), ("Valor", "valor", PESOS)], filas_resumen)
    resumen.column_dimensions["A"].width = 80

    gen = calculos.iva_generado(empresa, desde, hasta)
    ws, f = _hoja(wb, "IVA generado", "IVA generado (facturas emitidas)", empresa, desde, hasta, hoy)
    f = _tabla(
        ws, f,
        [("Factura", "numero", None), ("Tipo", "tipo", None), ("Cliente", "cliente", None), ("Emisión", "fecha", FECHA),
         ("Base antes de IVA", "subtotal", PESOS), ("IVA", "iva", PESOS), ("Total", "total", PESOS),
         ("Tarifa", "tarifa", PORCENTAJE)],
        _fraccion(gen["documentos"], "tarifa"), ("subtotal", "iva", "total"),
    )  # fmt: skip
    if gen["anulados"]:
        ws.cell(row=f, column=1, value="Anulados (no cuentan)").font = NEGRITA
        _tabla(ws, f + 1, [("Documento", "numero", None), ("Emisión", "fecha", FECHA), ("IVA", "iva", PESOS)],
               gen["anulados"])  # fmt: skip

    rec = calculos.iva_recaudado(empresa, desde, hasta)
    ws, f = _hoja(wb, "IVA recaudado", "IVA recaudado (pagos de clientes)", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Fecha", "fecha", FECHA), ("Recaudo", "recaudo", None), ("Cliente", "cliente", None),
         ("Factura", "documento", None), ("Dinero recibido", "recibido", PESOS),
         ("Cubierto (con retenciones)", "cubierto", PESOS), ("IVA del pago", "iva", PESOS), ("Reparto", "modo", None)],
        rec["pagos"], ("recibido", "cubierto", "iva"),
    )  # fmt: skip

    pend = calculos.iva_por_recaudar(empresa)
    ws, f = _hoja(wb, "IVA por cobrar", "IVA de facturas sin cobrar (a hoy)", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Factura", "numero", None), ("Cliente", "cliente", None), ("Emisión", "fecha", FECHA),
         ("Vencimiento", "vencimiento", FECHA), ("Saldo", "saldo", PESOS), ("IVA pendiente", "iva_pendiente", PESOS)],
        pend["documentos"], ("saldo", "iva_pendiente"),
    )  # fmt: skip

    desc = calculos.iva_descontable(empresa, desde, hasta)
    ws, f = _hoja(wb, "IVA descontable", "IVA de compras (descontable)", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Factura", "numero", None), ("Proveedor", "proveedor", None), ("NIT", "nit", None),
         ("Concepto", "concepto", None), ("Emisión", "fecha", FECHA), ("Periodo en que se descuenta",
         "periodo_descuento", FECHA), ("Base", "subtotal", PESOS), ("IVA", "iva", PESOS), ("Estado", "estado", None),
         ("Motivo", "motivo", None)],
        desc["facturas"], ("subtotal", "iva"),
    )  # fmt: skip

    recib = calculos.retenciones_recibidas(empresa, desde, hasta)
    ws, f = _hoja(wb, "Retenciones a favor", "Retenciones que le practicaron", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Fecha", "fecha", FECHA), ("Cliente", "cliente", None), ("NIT", "nit_cliente", None),
         ("Factura", "documento", None), ("Valor facturado", "valor_facturado", PESOS), ("IVA", "iva", PESOS),
         ("Base", "base", PESOS), ("Retención en la fuente", "retencion_fuente", PESOS),
         ("Tarifa", "tarifa_fuente", PORCENTAJE), ("ReteICA", "retencion_ica", PESOS),
         ("ReteIVA", "retencion_iva", PESOS), ("Neto recibido", "neto_recibido", PESOS), ("Estado", "estado", None),
         ("Soporte", "soporte", None)],
        _fraccion(recib["retenciones"], "tarifa_fuente"),
        ("retencion_fuente", "retencion_ica", "retencion_iva", "neto_recibido"),
    )  # fmt: skip

    pract = calculos.retenciones_practicadas(empresa, desde, hasta)
    ws, f = _hoja(wb, "Retenciones practicadas", "Retenciones que la empresa practicó", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Fecha", "fecha", FECHA), ("Origen", "origen", None), ("Beneficiario", "beneficiario", None),
         ("Identificación", "identificacion", None), ("Documento", "documento", None), ("Concepto", "concepto", None),
         ("Base", "base", PESOS), ("Retención en la fuente", "retencion_fuente", PESOS),
         ("Tarifa", "tarifa_fuente", PORCENTAJE), ("ReteICA", "retencion_ica", PESOS), ("Estado", "estado", None)],
        _fraccion(pract["retenciones"], "tarifa_fuente"), ("base", "retencion_fuente", "retencion_ica"),
    )  # fmt: skip

    ws, f = _hoja(wb, "Obligaciones", "Obligaciones pendientes (estimadas)", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Obligación", "nombre", None), ("Vence", "fecha_vencimiento", FECHA), ("Estado", "estado", None),
         ("Estimado", "estimado", PESOS), ("Declarado", "valor_declarado", PESOS), ("Pagado", "pagado", PESOS),
         ("Saldo", "saldo", PESOS), ("Por validar", "motivo_estimado", None)],
        obligaciones.pendientes(empresa, hoy), ("saldo",),
    )  # fmt: skip

    ws, f = _hoja(wb, "Reservas", "Dinero reservado para impuestos", empresa, desde, hasta, hoy)
    res = analisis.reservas(empresa, obligaciones.pendientes(empresa, hoy))
    f = _tabla(
        ws, f,
        [("Reserva", "nombre", None), ("Cuenta", "cuenta", None), ("Apartado (anotado)", "apartado", PESOS),
         ("Transferido (con referencia)", "transferido", PESOS), ("Usado en impuestos", "pagado", PESOS),
         ("Retirado", "retirado", PESOS), ("Saldo", "saldo", PESOS), ("Recomendado", "recomendado", PESOS),
         ("Diferencia", "diferencia", PESOS)],
        res["reservas"], ("saldo", "recomendado", "diferencia"),
    )  # fmt: skip
    from .models import ReservaTributaria

    movimientos = []
    for r in ReservaTributaria.objects.filter(empresa=empresa):
        for m in r.movimientos.filter(fecha__range=(desde, hasta)).order_by("fecha", "id"):
            movimientos.append({"reserva": r.nombre, "fecha": m.fecha, "tipo": m.get_tipo_display(), "valor": m.valor,
                                "descripcion": m.descripcion, "referencia": m.referencia,
                                "estado": "Vigente" if m.activo else f"Anulado: {m.motivo_anulacion}"})  # fmt: skip
    ws.cell(row=f, column=1, value="Movimientos del rango").font = NEGRITA
    _tabla(
        ws, f + 1,
        [("Reserva", "reserva", None), ("Fecha", "fecha", FECHA), ("Tipo", "tipo", None), ("Valor", "valor", PESOS),
         ("Descripción", "descripcion", None), ("Referencia", "referencia", None), ("Estado", "estado", None)],
        movimientos,
    )  # fmt: skip

    hist = analisis.historico(empresa, desde, hasta, "mes")
    ws, f = _hoja(wb, "Histórico", "Histórico mensual", empresa, desde, hasta, hoy)
    filas_hist = [{**g, "nombre": g["periodo"]["nombre"]} for g in hist["periodos"]]
    _tabla(
        ws, f,
        [("Periodo", "nombre", None), ("Ventas", "ventas", PESOS), ("IVA generado", "iva_generado", PESOS),
         ("IVA descontable", "iva_descontable", PESOS), ("IVA estimado", "iva_estimado", PESOS),
         ("Retenciones recibidas", "retenciones_recibidas", PESOS),
         ("Retenciones practicadas", "retenciones_practicadas", PESOS),
         ("Impuestos pagados", "impuestos_pagados", PESOS), ("Reservado al cierre", "reservado", PESOS)],
        filas_hist, ("ventas", "iva_generado", "iva_descontable", "iva_estimado", "retenciones_recibidas",
                     "retenciones_practicadas", "impuestos_pagados"),
    )  # fmt: skip

    ws, f = _hoja(wb, "Reglas", "Reglas tributarias usadas", empresa, desde, hasta, hoy)
    _tabla(
        ws, f,
        [("Regla", "nombre", None), ("Valor", "valor", None), ("Unidad", "unidad", None),
         ("Vigente desde", "vigente_desde", FECHA), ("Vigente hasta", "vigente_hasta", FECHA),
         ("Estado", "estado", None), ("Fuente", "fuente", None)],
        [r.explicar() for r in reglas.vigentes(hasta)],
    )  # fmt: skip

    for hoja in wb.worksheets:
        hoja.sheet_view.showGridLines = False
        hoja.freeze_panes = None
    salida = io.BytesIO()
    wb.save(salida)
    return salida.getvalue()
