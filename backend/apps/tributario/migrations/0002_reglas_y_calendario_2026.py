"""Reglas tributarias iniciales y calendario oficial 2026 (T-67). Idempotente y reversible.

Estado de cada fila (revisión del 11-dic-2026):
- VERIFICADA: leída directamente en la fuente oficial. UVT 2026 (Resolución DIAN 000238 de 2025) y el calendario
  tributario 2026 de la DIAN (PDF oficial `Calendario_Tributario_2026.pdf`: IVA bimestral y cuatrimestral, retención
  en la fuente mensual, renta de grandes contribuyentes, personas jurídicas y personas naturales).
- POR_VALIDAR: tomada de doctrina o compilaciones de la DIAN o de fuentes secundarias sin leer el texto oficial
  completo, o un proyecto aún no definitivo (UVT 2027). Los cálculos que la usan salen «por validar».
- No se carga ninguna tarifa de ICA: depende del municipio y de la actividad, y la registra el contador desde «Mi
  perfil tributario» (no se usa una tarifa genérica).
"""

import datetime
from decimal import Decimal

from django.db import migrations

D = datetime.date
REVISION = D(2026, 12, 11)
URL_CALENDARIO = "https://www.dian.gov.co/Calendarios/Calendario_Tributario_2026.pdf"
FUENTE_CALENDARIO = "Calendario tributario 2026, DIAN (plazos del DUR 1625 de 2016)"
URL_ICA = "https://www.haciendabogota.gov.co/es/impuestos/impuesto-de-industria-y-comercio-ica"
DIGITOS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]

REGLAS = [
    # (codigo, nombre, impuesto, tipo, jurisdiccion, unidad, valor, desde, hasta, fuente, url, estado, notas)
    ("UVT", "Unidad de valor tributario 2026", "GENERAL", "", "", "PESOS", Decimal("52374"), D(2026, 1, 1),
     D(2026, 12, 31), "Resolución DIAN 000238 de 2025 (art. 868 E.T.)",
     "https://normograma.dian.gov.co/dian/compilacion/docs/resolucion_dian_0238_2025.htm", "VERIFICADA", ""),
    ("UVT", "Unidad de valor tributario 2025", "GENERAL", "", "", "PESOS", Decimal("49799"), D(2025, 1, 1),
     D(2025, 12, 31), "Resolución DIAN 000193 de 2024 (art. 868 E.T.)", "", "POR_VALIDAR",
     "Valor citado por varias fuentes; la resolución no se leyó en esta revisión."),
    ("UVT", "Unidad de valor tributario 2027 (proyecto)", "GENERAL", "", "", "PESOS", Decimal("55673"),
     D(2027, 1, 1), D(2027, 12, 31), "Proyecto de resolución DIAN publicado el 25-nov-2026 (art. 868 E.T.)", "",
     "POR_VALIDAR", "Reemplazar con la resolución definitiva cuando la DIAN la expida."),
    ("IVA_UMBRAL_BIMESTRAL", "Ingresos del año anterior desde los que el IVA es bimestral", "IVA", "", "", "UVT",
     Decimal("92000"), D(2017, 1, 1), None, "Art. 600 del Estatuto Tributario (Ley 1819 de 2016)",
     "https://normograma.dian.gov.co/dian/compilacion/docs/estatuto_tributario.htm", "POR_VALIDAR",
     "Grandes contribuyentes y responsables de los arts. 477 y 481 declaran bimestral sin importar los ingresos."),
    ("RETEIVA_GENERAL", "Retención de IVA general (fracción del IVA)", "RETEIVA", "", "", "PORCENTAJE",
     Decimal("0.15"), D(2020, 1, 1), None, "Art. 437-1 E.T. (Ley 2010 de 2019) y DUR 1625 de 2016",
     "https://normograma.dian.gov.co/dian/compilacion/docs/estatuto_tributario.htm", "POR_VALIDAR",
     "Aplica cuando el cliente es agente de retención de IVA (art. 437-2). Solo informativa: la plataforma usa la "
     "retención que el cliente realmente practicó."),
    ("RENTA_TARIFA", "Tarifa general de renta de personas jurídicas", "RENTA", "JURIDICA", "", "PORCENTAJE",
     Decimal("0.35"), D(2023, 1, 1), None, "Art. 240 del Estatuto Tributario (Ley 2277 de 2022)",
     "https://normograma.dian.gov.co/dian/compilacion/docs/estatuto_tributario.htm", "POR_VALIDAR",
     "Se usa solo para una aproximación gruesa de la reserva de renta."),
    ("ICA_UMBRAL_BIMESTRAL", "Impuesto de ICA del año anterior desde el que se declara bimestral (Bogotá)", "ICA", "",
     "BOGOTA", "UVT", Decimal("391"), D(2020, 1, 1), None, "Secretaría Distrital de Hacienda de Bogotá", URL_ICA,
     "POR_VALIDAR", "Por debajo se declara una vez al año."),
]  # fmt: skip

IVA_BIMESTRAL = [
    ((1, 2), D(2026, 3, 1), [10, 11, 12, 13, 16, 17, 18, 19, 20, 24]),
    ((3, 4), D(2026, 5, 1), [12, 13, 14, 15, 19, 20, 21, 22, 25, 26]),
    ((5, 6), D(2026, 7, 1), [9, 10, 14, 15, 16, 17, 21, 22, 23, 24]),
    ((7, 8), D(2026, 9, 1), [9, 10, 11, 14, 15, 16, 17, 18, 21, 22]),
    ((9, 10), D(2026, 11, 1), [11, 12, 13, 17, 18, 19, 20, 23, 24, 25]),
    ((11, 12), D(2027, 1, 1), [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]),
]
IVA_CUATRIMESTRAL = [
    ((1, 4), D(2026, 5, 1), [12, 13, 14, 15, 19, 20, 21, 22, 25, 26]),
    ((5, 8), D(2026, 9, 1), [9, 10, 11, 14, 15, 16, 17, 18, 21, 22]),
    ((9, 12), D(2027, 1, 1), [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]),
]
RETEFUENTE = [
    (1, D(2026, 2, 1), [10, 11, 12, 13, 16, 17, 18, 19, 20, 23]),
    (2, D(2026, 3, 1), [10, 11, 12, 13, 16, 17, 18, 19, 20, 24]),
    (3, D(2026, 4, 1), [13, 14, 15, 16, 20, 21, 22, 23, 24, 27]),
    (4, D(2026, 5, 1), [12, 13, 14, 15, 19, 20, 21, 22, 25, 26]),
    (5, D(2026, 6, 1), [10, 11, 12, 16, 17, 18, 19, 22, 23, 24]),
    (6, D(2026, 7, 1), [9, 10, 14, 15, 16, 17, 21, 22, 23, 24]),
    (7, D(2026, 8, 1), [12, 13, 14, 18, 19, 20, 21, 24, 25, 26]),
    (8, D(2026, 9, 1), [9, 10, 11, 14, 15, 16, 17, 18, 21, 22]),
    (9, D(2026, 10, 1), [9, 13, 14, 15, 16, 19, 20, 21, 22, 23]),
    (10, D(2026, 11, 1), [11, 12, 13, 17, 18, 19, 20, 23, 24, 25]),
    (11, D(2026, 12, 1), [10, 11, 14, 15, 16, 17, 18, 21, 22, 23]),
    (12, D(2027, 1, 1), [13, 14, 15, 18, 19, 20, 21, 22, 25, 26]),
]
RENTA_JURIDICAS = [  # año gravable 2025
    (1, "Declaración y pago de la primera cuota", D(2026, 5, 1), [12, 13, 14, 15, 19, 20, 21, 22, 25, 26]),
    (2, "Pago de la segunda cuota", D(2026, 7, 1), [9, 10, 14, 15, 16, 17, 21, 22, 23, 24]),
]
RENTA_GRANDES = [  # año gravable 2025
    (1, "Pago de la primera cuota", D(2026, 2, 1), [10, 11, 12, 13, 16, 17, 18, 19, 20, 23]),
    (2, "Declaración y pago de la segunda cuota", D(2026, 4, 1), [13, 14, 15, 16, 20, 21, 22, 23, 24, 27]),
    (3, "Pago de la tercera cuota", D(2026, 6, 1), [10, 11, 12, 16, 17, 18, 19, 22, 23, 24]),
]
# Personas naturales, año gravable 2025: dos últimos dígitos del NIT → fecha.
RENTA_NATURALES = {
    (2026, 8): [("01-02", 12), ("03-04", 13), ("05-06", 14), ("07-08", 18), ("09-10", 19), ("11-12", 20),
                ("13-14", 21), ("15-16", 24), ("17-18", 25), ("19-20", 26), ("21-22", 27), ("23-24", 28),
                ("25-26", 31)],
    (2026, 9): [("27-28", 1), ("29-30", 2), ("31-32", 3), ("33-34", 4), ("35-36", 7), ("37-38", 8), ("39-40", 9),
                ("41-42", 10), ("43-44", 11), ("45-46", 14), ("47-48", 15), ("49-50", 16), ("51-52", 17),
                ("53-54", 18), ("55-56", 21), ("57-58", 22), ("59-60", 23), ("61-62", 24), ("63-64", 25),
                ("65-66", 28)],
    (2026, 10): [("67-68", 1), ("69-70", 2), ("71-72", 5), ("73-74", 6), ("75-76", 7), ("77-78", 8), ("79-80", 9),
                 ("81-82", 13), ("83-84", 14), ("85-86", 15), ("87-88", 16), ("89-90", 19), ("91-92", 20),
                 ("93-94", 21), ("95-96", 22), ("97-98", 23), ("99-00", 26)],
}  # fmt: skip
# ICA Bogotá 2026 (régimen común bimestral). No se pudo leer la página oficial en esta revisión: por validar.
ICA_BOGOTA_BIMESTRAL = [
    ((1, 2), D(2026, 4, 10)),
    ((3, 4), D(2026, 6, 12)),
    ((5, 6), D(2026, 8, 21)),
    ((7, 8), D(2026, 10, 9)),
    ((9, 10), D(2026, 12, 11)),
    ((11, 12), D(2027, 2, 12)),
]
ICA_BOGOTA_ANUAL_2026 = D(2027, 2, 26)


def _fin_de_mes(anio, mes):
    siguiente = D(anio + (mes == 12), mes % 12 + 1, 1)
    return siguiente - datetime.timedelta(days=1)


def _vencimientos():
    filas = []

    def agregar(impuesto, periodicidad, inicio, fin, digitos, fecha, *, tipo="", juris="", cuota=1, desc="",
                fuente=FUENTE_CALENDARIO, url=URL_CALENDARIO, estado="VERIFICADA"):  # fmt: skip
        filas.append(
            {
                "impuesto": impuesto, "periodicidad": periodicidad, "tipo_contribuyente": tipo, "jurisdiccion": juris,
                "periodo_inicio": inicio, "periodo_fin": fin, "cuota": cuota, "descripcion_cuota": desc,
                "digitos": digitos, "fecha_limite": fecha, "fuente": fuente, "url_fuente": url, "estado": estado,
            }
        )  # fmt: skip

    for (m1, m2), mes_pago, dias in IVA_BIMESTRAL:
        for dig, dia in zip(DIGITOS, dias, strict=True):
            agregar("IVA", "BIMESTRAL", D(2026, m1, 1), _fin_de_mes(2026, m2), dig, mes_pago.replace(day=dia))
    for (m1, m2), mes_pago, dias in IVA_CUATRIMESTRAL:
        for dig, dia in zip(DIGITOS, dias, strict=True):
            agregar("IVA", "CUATRIMESTRAL", D(2026, m1, 1), _fin_de_mes(2026, m2), dig, mes_pago.replace(day=dia))
    for mes, mes_pago, dias in RETEFUENTE:
        for dig, dia in zip(DIGITOS, dias, strict=True):
            agregar("RETEFUENTE", "MENSUAL", D(2026, mes, 1), _fin_de_mes(2026, mes), dig, mes_pago.replace(day=dia))
    ag = (D(2025, 1, 1), D(2025, 12, 31))
    for cuota, desc, mes_pago, dias in RENTA_JURIDICAS:
        for dig, dia in zip(DIGITOS, dias, strict=True):
            agregar("RENTA", "ANUAL", *ag, dig, mes_pago.replace(day=dia), tipo="JURIDICA", cuota=cuota, desc=desc)
    for cuota, desc, mes_pago, dias in RENTA_GRANDES:
        for dig, dia in zip(DIGITOS, dias, strict=True):
            agregar("RENTA", "ANUAL", *ag, dig, mes_pago.replace(day=dia), tipo="GRAN", cuota=cuota, desc=desc)
    for (anio, mes), pares in RENTA_NATURALES.items():
        for digitos, dia in pares:
            agregar("RENTA", "ANUAL", *ag, digitos, D(anio, mes, dia), tipo="NATURAL", desc="Declaración y pago")
    for (m1, m2), fecha in ICA_BOGOTA_BIMESTRAL:
        agregar("ICA", "BIMESTRAL", D(2026, m1, 1), _fin_de_mes(2026, m2), "", fecha, juris="BOGOTA",
                fuente="Calendario tributario 2026 de la Secretaría Distrital de Hacienda de Bogotá", url=URL_ICA,
                estado="POR_VALIDAR")  # fmt: skip
    agregar("ICA", "ANUAL", D(2026, 1, 1), D(2026, 12, 31), "", ICA_BOGOTA_ANUAL_2026, juris="BOGOTA",
            fuente="Calendario tributario de la Secretaría Distrital de Hacienda de Bogotá", url=URL_ICA,
            estado="POR_VALIDAR")  # fmt: skip
    return filas


CLAVE_VENC = ("impuesto", "periodicidad", "tipo_contribuyente", "jurisdiccion", "periodo_inicio", "cuota", "digitos")


def crear(apps, schema_editor):
    Regla = apps.get_model("tributario", "ReglaTributaria")
    Vencimiento = apps.get_model("tributario", "VencimientoOficial")
    for codigo, nombre, impuesto, tipo, juris, unidad, valor, desde, hasta, fuente, url, estado, notas in REGLAS:
        Regla.objects.update_or_create(
            codigo=codigo, concepto="", jurisdiccion=juris, tipo_contribuyente=tipo, vigente_desde=desde, version=1,
            defaults={"nombre": nombre, "impuesto": impuesto, "unidad": unidad, "valor": valor, "vigente_hasta": hasta,
                      "fuente_normativa": fuente, "url_fuente": url, "estado": estado, "fecha_revision": REVISION,
                      "notas": notas},
        )  # fmt: skip
    for fila in _vencimientos():
        clave = {k: fila[k] for k in CLAVE_VENC}
        Vencimiento.objects.update_or_create(**clave, defaults={k: v for k, v in fila.items() if k not in CLAVE_VENC})


def borrar(apps, schema_editor):
    Regla = apps.get_model("tributario", "ReglaTributaria")
    Vencimiento = apps.get_model("tributario", "VencimientoOficial")
    for codigo, _, _, tipo, juris, _, _, desde, *_ in REGLAS:
        Regla.objects.filter(codigo=codigo, jurisdiccion=juris, tipo_contribuyente=tipo, vigente_desde=desde,
                             version=1).delete()  # fmt: skip
    for fila in _vencimientos():
        Vencimiento.objects.filter(**{k: fila[k] for k in CLAVE_VENC}).delete()


class Migration(migrations.Migration):
    dependencies = [("tributario", "0001_initial")]
    operations = [migrations.RunPython(crear, borrar)]
