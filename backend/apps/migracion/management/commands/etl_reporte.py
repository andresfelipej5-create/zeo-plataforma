from django.core.management.base import BaseCommand

from apps.migracion.reportes import escribir_reporte

from . import lote


class Command(BaseCommand):
    help = "Regenera el reporte de un lote en data/reportes/lote_<n>/."

    def add_arguments(self, parser):
        parser.add_argument("--lote", required=True, type=int)

    def handle(self, *args, **o):
        self.stdout.write(escribir_reporte(lote(o["lote"])))
