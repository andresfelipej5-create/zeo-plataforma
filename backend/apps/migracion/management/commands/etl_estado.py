from django.core.management.base import BaseCommand

from apps.migracion.models import ArchivoFuente, Homologacion, Lote


class Command(BaseCommand):
    help = "Muestra los archivos extraídos, los lotes y las homologaciones pendientes."

    def handle(self, *args, **o):
        for a in ArchivoFuente.objects.all():
            self.stdout.write(
                f"Archivo {a.codigo} {a.sha256[:12]} ({a.creado_en:%Y-%m-%d %H:%M}): {a.filas.count()} filas"
            )
        for lote in Lote.objects.all()[:20]:
            aprobado = f", aprobado por {lote.aprobado_por}" if lote.aprobado_por else ""
            self.stdout.write(f"Lote {lote.pk}: {lote.get_estado_display()} (ensayo ok: {lote.ensayo_ok}{aprobado})")
        pendientes = Homologacion.objects.filter(estado=Homologacion.Estado.PROPUESTA).count()
        self.stdout.write(f"Homologaciones por aprobar: {pendientes}")
