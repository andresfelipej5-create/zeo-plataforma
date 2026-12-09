"""Libros de Excel SINTÉTICOS con la forma de los libros de control (mismos encabezados), con datos inventados.

Nunca se usan los Excel reales en pruebas (CLAUDE.md §6). Cada caso cubre una regla:
- ZEO101: factura pagada con retención en la fuente + ICA que cuadran al peso (R-P3).
- ZEO103: una factura para dos trabajos del mismo cliente (D-26), pagada completa.
- ZEO104: sin fecha de radicación (B-6) → bloqueada; su pago también.
- CC 1 en el libro de ZËO con su trabajo en JB (D-13) → la fila de ZËO es de control.
- CC001 en JB con dos clientes distintos (B-2) → dos cuentas de cobro, marcadas.
- Trabajo de CLIENTE BETA cobrado sin documento (D-12) → bloqueado hasta que se decida cómo se cobró (P-50).
- ZEO90 (2025, solo en INGRESOS) → saldo inicial (D-34); sin tarifas de 2025 → bloqueada.
- ZEO100 anulada en CONTROL IVA sin reemplazo confirmado (P-72) → bloqueada.
- PROV: dos costos de PROVEEDOR UNO pagados con un egreso con retenciones (R-G2); uno sin egreso (B-9); uno en 0
  (P-62); uno sin trabajo (R-L1); y un bloque por proveedor debajo (Q-06).
"""

import datetime

from openpyxl import Workbook

D = datetime.date
ENC_ZEO = [
    "FECHA TRABAJO",
    "CLIENTE/REFERENCIA",
    "CONCEPTO",
    "VT NETO",
    "No FAC",
    "V FAC",
    "V RECIBIDO",
    "IVA",
    "ING PAGO ",
    "FECHA RAD",
    "FECHA PAG",
    "TRANSP",
    "ASIST",
    "EQPO",
    "POST PRO",
    "FOTOS",
    "VIDEO",
    "NOTAS",
]
ENC_JB = [
    "FECHA TRABAJO",
    "CLIENTE/REFERENCIA",
    "CONCEPTO",
    "VALOR TOTAL",
    "No CC",
    "VALOR RECIBIDO",
    "FECHA RAD",
    "FECHA PAG",
    "TRANSP",
    "ASIST",
    "EQPO",
    "POST PRO",
    "FOTOS",
    "VIDEO",
    "NOTAS",
]
ENC_PROV = [
    None,
    "CLIENTE/REFERENCIA",
    "CONCEPTO",
    "PROVEEDOR",
    "V/TOTAL",
    "No CC/FAC",
    "FECHA PAGO",
    "TRANSP",
    "ASIST",
    "EQUIPO",
    "POST PRO",
    "FOTOS",
    "VIDEO",
    "NOTAS",
]
ENC_EGR = [None, "CONCEPTO", "PROVEEDOR", "V/TOTAL", "MEDIO DE PAGO", "NOTAS"]
ENC_IVA = [
    "FECHA FACT",
    "CLIENTE/REFERENCIA",
    "CONCEPTO",
    "VT NETO",
    "No CC/FAC",
    "V Fact",
    "V RECIBIDO",
    "IVA",
    "ING PAGO ",
    "FECHA RAD",
    "FECHA PAG",
    "TRANSP",
    "ASIST",
    "EQUIPO",
    "POST PRO",
    "FOTOS",
    "VIDEO",
    "NOTAS",
]


def _hoja(wb, nombre, titulo, encabezado, filas):
    ws = wb.create_sheet(nombre)
    if titulo:
        ws.cell(1, 1, titulo)
    for j, e in enumerate(encabezado, 1):
        if e:
            ws.cell(2, j, e)
    for i, fila in enumerate(filas, 3):
        for letra, valor in fila.items():
            ws[f"{letra}{i}"] = valor
    return ws


def libro_zeo(ruta, *, sin_encabezado_neto=False):
    wb = Workbook()
    wb.remove(wb.active)
    general = [
        {"A": "ENERO", "I": "BC/RAPPI"},
        {
            "A": "5",
            "B": "CLIENTE ALFA (MARCA UNO)",
            "C": "FOTOS Y POST",
            "D": 1000000,
            "E": "ZEO 101",
            "F": 1190000,
            "G": 1140340,
            "H": 190000,
            "I": "BC",
            "J": D(2026, 1, 6),
            "K": D(2026, 1, 20),
            "O": 400000,
            "P": 600000,
            "R": "nota de prueba",
        },
        {"A": "8 Y 9", "B": "CLIENTE ALFA (MARCA DOS)", "C": "ASIST", "D": 500000, "E": "ZEO103", "J": D(2026, 1, 10)},
        {"A": "20", "B": "CLIENTE ALFA", "C": "VIDEO", "D": 300000, "E": "ZEO103", "J": D(2026, 1, 10)},
        {"A": "12", "B": "CLIENTE BETA", "C": "TRANSP", "D": 200000, "G": 200000, "K": D(2026, 1, 30)},
        {"A": "15", "B": "CLIENTE GAMA", "C": "VIDEO", "D": 700000, "E": "CC 1"},
        {"C": "TOTAL MES", "D": "=SUM(D4:D8)"},
        {"A": "FEBRERO"},
        {"A": "3", "B": "CLIENTE BETA", "C": "EQPO", "D": 400000, "E": "ZEO104"},
        {"C": "TOTAL AÑO", "D": "=SUM(D4:D11)"},
        {"A": "1", "B": "COPIA VIEJA", "D": 999},
    ]
    encabezado = list(ENC_ZEO)
    if sin_encabezado_neto:
        encabezado[3] = "VALOR"
    _hoja(wb, "2026 GENERAL", "CONTROL GENERAL PRUEBA", encabezado, general)
    _hoja(
        wb,
        "INGRESOS MES",
        "INGRESOS MES",
        ENC_ZEO,
        [
            {"A": "ENERO", "I": "BC/RAPPI"},
            {
                "B": "CLIENTE ALFA (MARCA UNO)",
                "D": 1000000,
                "E": "ZEO101",
                "F": 1190000,
                "G": 1140340,
                "I": "BC",
                "K": D(2026, 1, 20),
            },
            {"B": "CLIENTE ALFA", "E": "ZEO103", "G": 952000, "I": "RAPPY", "K": D(2026, 1, 25)},
            {
                "B": "CLIENTE DELTA",
                "D": 300000,
                "E": "ZEO90",
                "G": 357000,
                "I": "BC",
                "J": D(2025, 12, 15),
                "K": D(2026, 1, 5),
            },
            {"A": "FEBRERO"},
            {"B": "CLIENTE BETA", "E": "ZEO104", "G": 476000, "I": "BC", "K": D(2026, 2, 20)},
        ],
    )
    _hoja(
        wb,
        "PROV",
        "nombre suelto",
        ENC_PROV,
        [
            {"A": "ENERO"},
            {
                "A": "5",
                "B": "CLIENTE ALFA (MARCA UNO)",
                "C": "FOTOS",
                "D": "PROVEEDOR UNO",
                "E": 300000,
                "F": "CC10",
                "G": "P20/01/26",
            },
            {"A": "8", "B": "CLIENTE ALFA", "C": "ASIST", "D": "PROVEEDOR UNO", "E": 200000, "G": "P20/01/26"},
            {"A": "12", "B": "CLIENTE BETA", "C": "TRANSP", "D": "PROVEEDOR DOS", "E": 150000, "G": "P25/01/26"},
            {"A": "15", "B": "OTRO", "C": "EQUIPO", "D": "PROVEEDOR UNO", "E": 0},
            {"A": "9", "B": "XYZ", "C": "ESPACIO", "D": "PROVEEDOR DOS", "E": 50000},
            {"D": "TOTAL MES", "E": "=SUM(E4:E8)"},
            {"A": "PROVEEDOR UNO"},
            {"A": "5", "B": "CLIENTE ALFA", "E": 300000},
        ],
    )
    _hoja(
        wb,
        "EGRESOS MES",
        None,
        ENC_EGR,
        [
            {"A": "ENERO"},
            {"A": 21, "B": "PG ASISTENCIA", "C": "PROVEEDOR UNO", "D": 475170, "E": "BC"},
            {"A": 22, "B": "ARRIENDO", "C": "INMOBILIARIA X", "D": 1000000, "E": "BC"},
            {"C": "TOTAL TODO", "D": "=SUM(D4:D5)"},
        ],
    )
    _hoja(
        wb,
        "CONTROL IVA",
        "IVA",
        ENC_IVA,
        [
            {"A": "ENERO"},
            {"A": D(2026, 1, 3), "B": "ANULADA", "D": 100000, "E": "ZEO100", "J": D(2026, 1, 3)},
        ],
    )
    gastos = wb.create_sheet("GASTOS FIJOS MES")
    for j, v in enumerate(["CATEGORÍA", "ENERO", "FEBRERO"], 1):
        gastos.cell(1, j, v)
    for j, v in enumerate(["ARRIENDO", 1000000, 1000000], 1):
        gastos.cell(2, j, v)
    for j, v in enumerate(["TOTAL", "=SUM(B2)", "=SUM(C2)"], 1):
        gastos.cell(3, j, v)
    wb.save(ruta)
    return ruta


def libro_jb(ruta):
    wb = Workbook()
    wb.remove(wb.active)
    _hoja(
        wb,
        "2026 GENERAL",
        "CONTROL GENERAL JB PRUEBA",
        ENC_JB,
        [
            {"A": "ENERO"},
            {
                "A": "15",
                "B": "CLIENTE GAMA",
                "C": "VIDEO",
                "D": 700000,
                "E": "CC001",
                "F": 700000,
                "G": D(2026, 1, 16),
                "H": D(2026, 1, 30),
            },
            {"A": "20", "B": "CLIENTE EPSILON", "C": "ASIST", "D": 250000, "E": "CC001", "G": D(2026, 1, 21)},
        ],
    )
    wb.save(ruta)
    return ruta
