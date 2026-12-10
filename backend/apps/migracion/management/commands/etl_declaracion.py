from django.core.management.base import BaseCommand, CommandError

from apps.migracion.declaraciones import ErrorDeclaracion, registrar_declaracion
from apps.migracion.models import DeclaracionRetencion

from . import usuario


class Command(BaseCommand):
    help = (
        "Registra la retención en la fuente declarada en el formulario 350 de un mes (control C-16, D-39). "
        "Sin --valor, lista lo registrado."
    )

    def add_arguments(self, parser):
        parser.add_argument("--periodo", help="Mes declarado, AAAA-MM")
        parser.add_argument("--valor", help="Pesos declarados en el concepto")
        parser.add_argument("--concepto", default="SERVICIOS", choices=DeclaracionRetencion.Concepto.values)
        parser.add_argument("--fuente", default="", help="Formulario 350 número…, correo de la contadora…")
        parser.add_argument("--empresa", default="ZEO")
        parser.add_argument("--usuario")

    def handle(self, *args, **o):
        if o["valor"] is None:
            for d in DeclaracionRetencion.objects.select_related("empresa"):
                self.stdout.write(f"{d.empresa.codigo} {d.periodo:%Y-%m} {d.concepto}: {d.valor} ({d.fuente})")
            return
        if not o["periodo"] or not o["usuario"]:
            raise CommandError("Para registrar se necesitan --periodo, --valor, --fuente y --usuario.")
        try:
            d = registrar_declaracion(
                periodo=o["periodo"],
                valor=o["valor"],
                fuente=o["fuente"],
                concepto=o["concepto"],
                empresa=o["empresa"],
                usuario=usuario(o["usuario"]),
            )
        except ErrorDeclaracion as error:
            raise CommandError(str(error)) from error
        self.stdout.write(
            self.style.SUCCESS(
                f"{d.empresa.codigo} {d.periodo:%Y-%m} {d.concepto}: {d.valor}. Vuelva a transformar para aplicarlo."
            )
        )
