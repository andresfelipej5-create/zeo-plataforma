"""Parámetros tributarios de 2025 (D-38) y retención en la fuente a proveedores por servicios (D-39).

- D-38: el saldo inicial (D-34) son facturas de 2025. IVA 19 % es la tarifa general (art. 468 del Estatuto
  Tributario). RTE FTE 4 % y ReteICA 9,66 por mil son lo que los clientes le retienen a ZËO, con los mismos valores
  que 2026; la contadora debe confirmarlos (P-80, P-81).
- D-39: lo que ZËO les retiene a sus proveedores por servicios: 4 % si el proveedor declara renta y 6 % si no. Las
  fechas exactas de vigencia (Decreto 572 de 2025, su suspensión y su restablecimiento en 2026) y las bases mínimas
  las confirma la contadora (P-80): mientras tanto la base mínima queda vacía ("sin confirmar") y la vigencia empieza
  el 1-ene-2025.

Agrega filas y no cambia las de 2026. Al deshacer, borra solo las filas que crea esta migración.
"""

import datetime
from decimal import Decimal

from django.db import migrations

DESDE_2025 = datetime.date(2025, 1, 1)
HASTA_2025 = datetime.date(2025, 12, 31)
POR_CONFIRMAR = " Por confirmar con la contadora (P-80, P-81)."

PARAMETROS = [
    # (código, porcentaje, vigente_desde, vigente_hasta, notas)
    ("IVA", Decimal("0.19"), DESDE_2025, HASTA_2025, "IVA general sobre servicios en 2025 (D-38)."),
    (
        "RTE_FTE",
        Decimal("0.04"),
        DESDE_2025,
        HASTA_2025,
        "Retención en la fuente que los clientes practican a ZËO por servicios, 2025 (D-38)." + POR_CONFIRMAR,
    ),
    (
        "RTE_ICA",
        Decimal("0.00966"),
        DESDE_2025,
        HASTA_2025,
        "ReteICA 9,66 por mil que los clientes practican a ZËO, 2025 (D-38)." + POR_CONFIRMAR,
    ),
    (
        "RF_SERV_D",
        Decimal("0.04"),
        DESDE_2025,
        None,
        "Retención en la fuente que ZËO practica a proveedores declarantes de renta, por servicios (D-39)."
        " Vigencias exactas y base mínima por confirmar con la contadora (P-80).",
    ),
    (
        "RF_SERV_ND",
        Decimal("0.06"),
        DESDE_2025,
        None,
        "Retención en la fuente que ZËO practica a proveedores no declarantes de renta, por servicios (D-39)."
        " Vigencias exactas y base mínima por confirmar con la contadora (P-80).",
    ),
]


def crear(apps, schema_editor):
    Parametro = apps.get_model("catalogos", "ParametroTributario")
    for codigo, pct, desde, hasta, notas in PARAMETROS:
        Parametro.objects.update_or_create(
            codigo=codigo, vigente_desde=desde, defaults={"porcentaje": pct, "vigente_hasta": hasta, "notas": notas}
        )


def borrar(apps, schema_editor):
    Parametro = apps.get_model("catalogos", "ParametroTributario")
    for codigo, _, desde, _, _ in PARAMETROS:
        Parametro.objects.filter(codigo=codigo, vigente_desde=desde).delete()


class Migration(migrations.Migration):
    dependencies = [("catalogos", "0004_codigos_retencion_proveedores")]
    operations = [migrations.RunPython(crear, borrar)]
