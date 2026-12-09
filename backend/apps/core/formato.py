"""Formatos para los mensajes que el servidor le muestra a la persona y para las respuestas de la API."""

from decimal import Decimal

CENTAVO = Decimal("0.01")


def pesos(valor: Decimal) -> str:
    """$1.234.567 (como se muestra en pantalla), para los mensajes de error."""
    entero = f"{valor:,.0f}".replace(",", ".")
    return f"${entero}"


def montos_a_texto(datos):
    """La API envía montos como texto decimal (CLAUDE.md §4.2): convierte los Decimal de un resultado a "123.45"."""
    if isinstance(datos, Decimal):
        return str(datos.quantize(CENTAVO))
    if isinstance(datos, dict):
        return {k: montos_a_texto(v) for k, v in datos.items()}
    if isinstance(datos, (list, tuple)):
        return [montos_a_texto(v) for v in datos]
    return datos
