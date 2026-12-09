"""Reglas de transformación del ETL (docs/etl/ETL_TRANSFORMATION_RULES.md): funciones puras, sin Django ni base.

Cada función devuelve el valor normalizado y una lista de MOTIVOS (códigos en minúsculas) cuando hubo una duda.
Nunca se "corrige" un dato a lo probable: si no hay una sola lectura posible, el valor queda vacío con su motivo.
Una celda es el dict de la capa cruda: {"v": texto, "t": "n"|"s"|"d"|"b"|"e", "f": fórmula?} o None.
"""
