"""Reporte de un lote en data/reportes/lote_<n>/ (ETL_EXECUTION_GUIDE.md §3).

Contiene nombres reales: queda en data/ (fuera de Git) y no se copia a docs/.
"""

import csv
import json
from collections import Counter
from pathlib import Path

from .extraccion import directorio_datos
from .models import Homologacion, Lote, RegistroStaging
from .validacion import PENDIENTES

E = RegistroStaging.Estado
COLUMNAS = ["entidad", "clave_natural", "estado", "motivos", "filas_origen", "datos"]


def _escribir_csv(ruta: Path, filas: list[dict], columnas: list[str]):
    with ruta.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=columnas, delimiter=";", extrasaction="ignore")
        w.writeheader()
        w.writerows(filas)


def _fila(reg: RegistroStaging) -> dict:
    return {
        "entidad": reg.entidad,
        "clave_natural": reg.clave_natural,
        "estado": reg.estado,
        "motivos": " | ".join(reg.motivos),
        "filas_origen": " ".join(f.origen for f in reg.filas_origen.all()),
        "datos": json.dumps(reg.datos, ensure_ascii=False, default=str)[:2000],
    }


def escribir_reporte(lote: Lote) -> str:
    carpeta = directorio_datos() / "reportes" / f"lote_{lote.pk}"
    carpeta.mkdir(parents=True, exist_ok=True)
    registros = list(lote.registros.prefetch_related("filas_origen__archivo").order_by("entidad", "id"))
    for estado, nombre in (
        (E.BLOQUEADO, "bloqueados"),
        (E.REVISAR, "revisar"),
        (E.SIN_DESTINO, "sin_destino"),
        (E.EXCLUIDO, "excluidos"),
    ):
        _escribir_csv(carpeta / f"{nombre}.csv", [_fila(r) for r in registros if r.estado == estado], COLUMNAS)
    _escribir_csv(
        carpeta / "homologaciones.csv",
        [
            {
                "id": h.pk,
                "tipo": h.tipo,
                "estado": h.estado,
                "texto": h.texto_ejemplo,
                "destino_propuesto": h.destino_nombre,
                "referencia": h.referencia,
                "regla": h.regla,
                "apariciones": h.apariciones,
            }
            for h in Homologacion.objects.order_by("estado", "tipo", "destino_nombre")
        ],
        ["id", "tipo", "estado", "texto", "destino_propuesto", "referencia", "regla", "apariciones"],
    )
    partidas = []
    for codigo, control in lote.controles.items():
        for p in control.get("partidas", []):
            partidas.append({"control": codigo, **p})
    _escribir_csv(carpeta / "conciliacion.csv", partidas, ["control", "origen", "diferencia", "explicacion"])

    lineas = [
        f"# Reporte del lote {lote.pk}",
        "",
        f"- Estado: **{lote.get_estado_display()}** · corte {lote.fecha_corte:%d/%m/%Y} · año {lote.anio}",
        f"- Archivos: {', '.join(f'{a.codigo} ({a.sha256[:10]})' for a in lote.archivos.all())}",
        f"- Versión de reglas: `{lote.version_reglas[:16]}`",
        "",
        "## Registros por entidad y estado",
        "",
        "| Entidad | " + " | ".join(E.values) + " | Total |",
        "|---|" + "---:|" * (len(E.values) + 1),
    ]
    for entidad, por_estado in sorted(lote.conteos.items()):
        total = sum(por_estado.values())
        lineas.append(f"| {entidad} | " + " | ".join(str(por_estado.get(e, 0)) for e in E.values) + f" | {total} |")
    motivos = Counter(m for r in registros if r.estado in (E.BLOQUEADO, E.REVISAR) for m in r.motivos)
    lineas += ["", "## Motivos más frecuentes (bloqueados y por revisar)", "", "| Motivo | Registros |", "|---|---:|"]
    lineas += [f"| {m} | {n} |" for m, n in motivos.most_common(30)]
    lineas += ["", "## Controles de dinero", "", "| Control | Nombre | Excel | Residual |", "|---|---|---:|---:|"]
    for codigo, c in lote.controles.items():
        if c.get("sin_declaracion"):
            meses = ", ".join(c["sin_declaracion"])
            lineas.append(f"| {codigo} | {c['nombre']} | — | pendiente: falta lo declarado de {meses} |")
        elif c.get("pendiente"):
            lineas.append(f"| {codigo} | {c['nombre']} | — | pendiente (piloto) |")
        else:
            lineas.append(f"| {codigo} | {c['nombre']} | {c.get('excel', '—')} | {c.get('residual', '—')} |")
    pendientes_h = Homologacion.objects.filter(estado=Homologacion.Estado.PROPUESTA).count()
    lineas += ["", f"Homologaciones por aprobar: **{pendientes_h}** (ver `homologaciones.csv`)."]
    if lote.resultado_carga:
        r = lote.resultado_carga
        lineas += ["", f"## Última carga ({r.get('modo')}, {r.get('fecha', '')[:19]})", ""]
        lineas += [f"- Fases: {r.get('fases')}", f"- Conteos: `{json.dumps(r.get('conteos', {}))}`"]
        lineas += [f"- Cuadres: `{json.dumps(r.get('cuadres', {}))}`"]
        lineas += [f"- Fallas: {len(r.get('fallas', []))}"] + [f"  - {f}" for f in r.get("fallas", [])[:30]]
        if r.get("conflictos"):
            lineas += [f"- Conflictos (no se sobrescribieron): {len(r['conflictos'])}"]
    lineas += ["", f"Controles pendientes para el piloto: {', '.join(PENDIENTES)}."]
    (carpeta / "resumen.md").write_text("\n".join(lineas) + "\n", encoding="utf-8")
    lote.ruta_reporte = str(carpeta)
    lote.save(update_fields=["ruta_reporte"])
    return str(carpeta)
