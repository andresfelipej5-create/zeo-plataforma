"""Capa cruda (ETL_ARCHITECTURE.md §3.1): copia exacta del archivo y una `FilaCruda` por fila con datos.

El original nunca se modifica: se abre en solo lectura, se copia byte a byte a `data/originales/<sha256>.xlsx` y se
lee dos veces (valor guardado por Excel y fórmula). Un archivo ya registrado (mismo hash) no se vuelve a leer.
"""

import datetime
import hashlib
import json
import logging
import shutil
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

from .models import ArchivoFuente, FilaCruda

log = logging.getLogger("zeo.migracion")

# D-35: el formulario de proveedores tiene datos personales y bancarios; no entra al ETL.
ARCHIVOS_PROHIBIDOS = {"proveedores.xlsx"}
CODIGOS = {"CG_ZEO", "CG_JB"}


class ErrorExtraccion(Exception):
    """El archivo no se puede registrar. El mensaje se muestra tal cual."""


def directorio_datos() -> Path:
    return Path(settings.ETL_DATA_DIR)


def sha256_de(ruta: Path) -> str:
    h = hashlib.sha256()
    with ruta.open("rb") as f:
        for bloque in iter(lambda: f.read(1 << 20), b""):
            h.update(bloque)
    return h.hexdigest()


def _celda(valor, formula) -> dict | None:
    """Valor de Excel → {"v", "t", "f"?}. Números como texto (sin perder decimales), fechas ISO."""
    if valor is None and formula is None:
        return None
    if isinstance(valor, str) and not valor.strip() and formula is None:
        return None
    if isinstance(valor, bool):
        celda = {"v": str(valor), "t": "b"}
    elif isinstance(valor, int | float):
        celda = {"v": repr(valor) if isinstance(valor, float) else str(valor), "t": "n"}
    elif isinstance(valor, datetime.datetime | datetime.date):
        celda = {"v": valor.isoformat(), "t": "d"}
    elif isinstance(valor, str) and valor.startswith("#") and valor.endswith(("!", "?", "A")):
        celda = {"v": valor, "t": "e"}
    elif valor is None:
        celda = {"v": "", "t": "s"}
    else:
        celda = {"v": str(valor), "t": "s"}
    if isinstance(formula, str) and formula.startswith("="):
        celda["f"] = formula
    return celda


def leer_libro(ruta: Path):
    """Genera (hoja, fila, celdas) de todas las filas con datos de todas las hojas."""
    valores = load_workbook(ruta, read_only=True, data_only=True)
    formulas = load_workbook(ruta, read_only=True, data_only=False)
    try:
        for hoja in valores.sheetnames:
            filas_f = formulas[hoja].iter_rows()
            for n, fila_v in enumerate(valores[hoja].iter_rows(), 1):
                fila_f = next(filas_f, ())
                celdas = {}
                for j, cv in enumerate(fila_v):
                    cf = fila_f[j] if j < len(fila_f) else None
                    celda = _celda(cv.value, getattr(cf, "value", None) if cf is not None else None)
                    if celda is not None:
                        celdas[get_column_letter(j + 1)] = celda
                if celdas:
                    yield hoja, n, celdas
    finally:
        valores.close()
        formulas.close()


@transaction.atomic
def registrar_archivo(ruta: str | Path, codigo: str, usuario=None) -> tuple[ArchivoFuente, bool]:
    """Registra un Excel en la capa cruda → (archivo, es_nuevo). Mismo hash = mismo archivo: no hace nada."""
    ruta = Path(ruta)
    if ruta.name.lower() in ARCHIVOS_PROHIBIDOS:
        raise ErrorExtraccion(f"«{ruta.name}» no se procesa (D-35): tiene datos personales de los proveedores.")
    if codigo not in CODIGOS:
        raise ErrorExtraccion(f"Código desconocido «{codigo}». Use uno de: {', '.join(sorted(CODIGOS))}.")
    if not ruta.is_file():
        raise ErrorExtraccion(f"No existe el archivo {ruta}.")
    sha = sha256_de(ruta)
    existente = ArchivoFuente.objects.filter(sha256=sha).first()
    if existente:
        if existente.codigo != codigo:
            raise ErrorExtraccion(f"Ese archivo ya está registrado con el código {existente.codigo}.")
        return existente, False

    destino = directorio_datos() / "originales" / f"{sha}{ruta.suffix.lower()}"
    destino.parent.mkdir(parents=True, exist_ok=True)
    if not destino.exists():
        shutil.copyfile(ruta, destino)
    if sha256_de(destino) != sha:
        raise ErrorExtraccion("La copia del archivo no coincide con el original (hash distinto).")

    archivo = ArchivoFuente.objects.create(
        codigo=codigo,
        nombre_original=ruta.name,
        sha256=sha,
        tamano=ruta.stat().st_size,
        modificado_en=datetime.datetime.fromtimestamp(ruta.stat().st_mtime, tz=timezone.get_current_timezone()),
        ruta_copia=str(destino),
        creado_por=usuario,
        actualizado_por=usuario,
    )
    hojas, filas = [], []
    for hoja, n, celdas in leer_libro(destino):
        if hoja not in hojas:
            hojas.append(hoja)
        contenido = json.dumps(celdas, sort_keys=True, ensure_ascii=False)
        filas.append(
            FilaCruda(
                archivo=archivo,
                hoja=hoja,
                fila=n,
                celdas=celdas,
                hash_contenido=hashlib.sha256(contenido.encode()).hexdigest(),
            )
        )
    FilaCruda.objects.bulk_create(filas, batch_size=500)
    archivo.hojas = hojas
    archivo.save(update_fields=["hojas"])
    log.info("Archivo %s registrado: %s filas en %s hojas", codigo, len(filas), len(hojas))
    return archivo, True


def ultimo_archivo(codigo: str) -> ArchivoFuente | None:
    return ArchivoFuente.objects.filter(codigo=codigo).order_by("-creado_en", "-id").first()
