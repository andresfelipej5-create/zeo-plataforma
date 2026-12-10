from django.core.management.base import BaseCommand, CommandError

from apps.migracion.decisiones import ErrorDecision, resolver_homologacion
from apps.migracion.models import Homologacion

from . import usuario


class Command(BaseCommand):
    help = "Aprueba o rechaza una homologación (id de homologaciones.csv), con el destino propuesto o uno corregido."

    def add_arguments(self, parser):
        parser.add_argument("--id", required=True, type=int)
        parser.add_argument("--rechazar", action="store_true")
        parser.add_argument("--destino", help="Nombre correcto del tercero")
        parser.add_argument("--referencia", help="Clientes: marca o proyecto")
        parser.add_argument("--destino-id", type=int, help="Id de un tercero que ya existe en la plataforma")
        parser.add_argument("--usuario", required=True)

    def handle(self, *args, **o):
        try:
            h = Homologacion.objects.get(pk=o["id"])
        except Homologacion.DoesNotExist:
            raise CommandError(f"No existe la homologación {o['id']}.") from None
        try:
            h = resolver_homologacion(
                h,
                usuario=usuario(o["usuario"]),
                aprobar=not o["rechazar"],
                destino=o.get("destino"),
                referencia=o.get("referencia"),
                destino_id=o.get("destino_id"),
            )
        except ErrorDecision as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS(f"{h.texto_ejemplo} → {h.destino_nombre}: {h.get_estado_display()}"))
