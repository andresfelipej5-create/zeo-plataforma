"""Versión de las reglas de un lote: hash del código que transforma + decisiones, homologaciones y retenciones
declaradas (C-16) vigentes.

La carga definitiva exige que la versión actual sea la misma del lote ensayado (compuerta 1): si alguien cambió una
regla o una decisión después del ensayo, hay que transformar y ensayar otra vez.
"""

import hashlib
import json
from pathlib import Path

from .models import Decision, DeclaracionRetencion, Homologacion

DIRECTORIO = Path(__file__).resolve().parent
ARCHIVOS = ["perfiles.py", "transformacion.py", "validacion.py", "reglas"]


def version_actual() -> str:
    h = hashlib.sha256()
    for nombre in ARCHIVOS:
        ruta = DIRECTORIO / nombre
        for archivo in sorted(ruta.rglob("*.py")) if ruta.is_dir() else [ruta]:
            h.update(archivo.name.encode())
            h.update(archivo.read_bytes().replace(b"\r\n", b"\n"))
    decisiones = list(
        Decision.objects.filter(vigente=True).order_by("id").values_list("id", "clave_natural", "campo", "valor")
    )
    homologaciones = list(
        Homologacion.objects.order_by("id").values_list("id", "estado", "destino_nombre", "referencia", "destino_id")
    )
    declaraciones = list(
        DeclaracionRetencion.objects.order_by("id").values_list("id", "empresa_id", "periodo", "concepto", "valor")
    )
    h.update(json.dumps([decisiones, homologaciones, declaraciones], default=str, sort_keys=True).encode())
    return h.hexdigest()
