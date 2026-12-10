import json

from django.core.management.base import BaseCommand, CommandError

from apps.migracion.decisiones import ErrorDecision, registrar_decision

from . import usuario


class Command(BaseCommand):
    help = "Registra una decisión sobre un registro (clave natural + campo). El valor va en JSON o como texto."

    def add_arguments(self, parser):
        parser.add_argument("--clave", required=True)
        parser.add_argument("--campo", required=True)
        parser.add_argument("--valor", required=True, help='JSON (p. ej. true, ["a","b"], "2026-03-14") o texto')
        parser.add_argument("--motivo", required=True, help="Justificación: cite la P-xx o la D-xx")
        parser.add_argument("--usuario", required=True)

    def handle(self, *args, **o):
        try:
            valor = json.loads(o["valor"])
        except json.JSONDecodeError:
            valor = o["valor"]
        try:
            d = registrar_decision(
                clave=o["clave"],
                campo=o["campo"],
                valor=valor,
                justificacion=o["motivo"],
                usuario=usuario(o["usuario"]),
            )
        except ErrorDecision as error:
            raise CommandError(str(error)) from error
        self.stdout.write(self.style.SUCCESS(f"Decisión {d.pk} registrada. Vuelva a transformar para aplicarla."))
