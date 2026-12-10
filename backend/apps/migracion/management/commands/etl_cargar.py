import sys

from django.core.management.base import BaseCommand, CommandError

from apps.migracion.carga import ErrorCarga, cargar_definitivo, ensayar, fases
from apps.migracion.reportes import escribir_reporte

from . import lote, usuario


class Command(BaseCommand):
    help = "Carga un lote. Por defecto en ENSAYO (se revierte). --definitivo --confirmar para cargar de verdad."

    def add_arguments(self, parser):
        parser.add_argument("--lote", required=True, type=int)
        parser.add_argument("--fase", default="1-7", help="Fases a cargar, p. ej. 1-7 o 1,2,4")
        parser.add_argument("--definitivo", action="store_true")
        parser.add_argument("--confirmar", action="store_true")
        parser.add_argument("--usuario")

    def handle(self, *args, **o):
        el_lote = lote(o["lote"])
        a_cargar = fases(o["fase"])
        if o["definitivo"]:
            if not o["confirmar"]:
                raise CommandError("La carga definitiva exige --confirmar.")
            try:
                resultado = cargar_definitivo(el_lote, a_cargar, usuario(o.get("usuario")))
            except ErrorCarga as error:
                escribir_reporte(el_lote)
                self.stderr.write(str(error))
                sys.exit(2)
            self.stdout.write(self.style.SUCCESS(f"Lote {el_lote.pk} cargado. Respaldo: {resultado.get('respaldo')}"))
        else:
            resultado = ensayar(el_lote, a_cargar)
            el_lote.refresh_from_db()
            ruta = escribir_reporte(el_lote)
            self.stdout.write(f"Ensayo del lote {el_lote.pk} (revertido). Reporte: {ruta}")
            for entidad, c in sorted(resultado.get("conteos", {}).items()):
                self.stdout.write(f"  {entidad}: {c}")
            if resultado["fallas"]:
                for falla in resultado["fallas"][:20]:
                    self.stderr.write(f"  - {falla}")
                sys.exit(2)
            self.stdout.write(self.style.SUCCESS("Ensayo correcto. Revise el reporte y apruébelo con etl_aprobar."))
