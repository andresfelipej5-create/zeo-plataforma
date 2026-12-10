import sys

from django.core.management.base import BaseCommand, CommandError

from apps.migracion.carga import ErrorCarga, revertir

from . import lote, usuario


class Command(BaseCommand):
    help = "Revierte un lote cargado: borra lo que creó, si nadie lo modificó después."

    def add_arguments(self, parser):
        parser.add_argument("--lote", required=True, type=int)
        parser.add_argument("--usuario", required=True)
        parser.add_argument("--confirmar", action="store_true")

    def handle(self, *args, **o):
        if not o["confirmar"]:
            raise CommandError("Revertir exige --confirmar.")
        try:
            resultado = revertir(lote(o["lote"]), usuario(o["usuario"]))
        except ErrorCarga as error:
            self.stderr.write(str(error))
            sys.exit(2)
        self.stdout.write(self.style.SUCCESS(f"Lote revertido: {resultado['borrados']} registros borrados."))
