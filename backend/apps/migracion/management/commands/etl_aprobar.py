from django.core.management.base import BaseCommand, CommandError

from apps.migracion.carga import ErrorCarga, aprobar_ensayo

from . import lote, usuario


class Command(BaseCommand):
    help = "Aprueba el ensayo de un lote (compuerta 1). Solo un administrador."

    def add_arguments(self, parser):
        parser.add_argument("--lote", required=True, type=int)
        parser.add_argument("--usuario", required=True)

    def handle(self, *args, **o):
        try:
            el_lote = aprobar_ensayo(lote(o["lote"]), usuario(o["usuario"]))
        except ErrorCarga as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS(f"Ensayo del lote {el_lote.pk} aprobado por {o['usuario']}."))
