from django.core.management.base import BaseCommand, CommandError

from apps.migracion.extraccion import ErrorExtraccion, registrar_archivo

from . import usuario


class Command(BaseCommand):
    help = "Registra un Excel en la capa cruda (copia + hash + filas). El mismo archivo dos veces no hace nada."

    def add_arguments(self, parser):
        parser.add_argument("--archivo", required=True)
        parser.add_argument("--codigo", required=True, help="CG_ZEO o CG_JB")
        parser.add_argument("--usuario")

    def handle(self, *args, **o):
        try:
            archivo, nuevo = registrar_archivo(o["archivo"], o["codigo"], usuario(o.get("usuario")))
        except ErrorExtraccion as error:
            raise CommandError(str(error)) from error
        estado = "registrado" if nuevo else "ya estaba registrado (mismo hash)"
        self.stdout.write(f"{archivo.codigo} {archivo.sha256[:12]}: {estado}; {archivo.filas.count()} filas.")
