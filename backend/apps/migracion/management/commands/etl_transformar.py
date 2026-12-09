import datetime

from django.core.management.base import BaseCommand, CommandError

from apps.migracion.reportes import escribir_reporte
from apps.migracion.transformacion import ErrorTransformacion, transformar

from . import usuario


class Command(BaseCommand):
    help = "Crea un lote nuevo con el staging (desde lo último extraído) y escribe su reporte."

    def add_arguments(self, parser):
        parser.add_argument("--corte", required=True, help="Fecha de corte AAAA-MM-DD (R-E1)")
        parser.add_argument("--anio", type=int, default=2026)
        parser.add_argument("--usuario")

    def handle(self, *args, **o):
        try:
            corte = datetime.date.fromisoformat(o["corte"])
        except ValueError:
            raise CommandError("La fecha de corte debe ser AAAA-MM-DD.") from None
        try:
            lote = transformar(fecha_corte=corte, anio=o["anio"], usuario=usuario(o.get("usuario")))
        except ErrorTransformacion as error:
            raise CommandError(str(error)) from error
        ruta = escribir_reporte(lote)
        self.stdout.write(f"Lote {lote.pk} transformado. Reporte: {ruta}")
        for entidad, estados in sorted(lote.conteos.items()):
            self.stdout.write(f"  {entidad}: " + ", ".join(f"{k} {v}" for k, v in sorted(estados.items())))
