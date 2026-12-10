import datetime

import pytest

from apps.core.permissions import ROL_ADMINISTRADOR
from apps.migracion import carga
from apps.migracion.declaraciones import registrar_declaracion
from apps.migracion.extraccion import registrar_archivo
from apps.migracion.models import Homologacion
from apps.migracion.transformacion import transformar

from .libros import libro_jb, libro_zeo

CORTE = datetime.date(2026, 12, 6)


@pytest.fixture(autouse=True)
def datos_etl(settings, tmp_path):
    """Copias, reportes y respaldos de las pruebas en una carpeta temporal (nunca en data/)."""
    settings.ETL_DATA_DIR = tmp_path / "data"
    return settings.ETL_DATA_DIR


@pytest.fixture
def libros(tmp_path):
    return {"CG_ZEO": libro_zeo(tmp_path / "zeo.xlsx"), "CG_JB": libro_jb(tmp_path / "jb.xlsx")}


@pytest.fixture
def extraidos(db, libros):
    return {codigo: registrar_archivo(ruta, codigo)[0] for codigo, ruta in libros.items()}


@pytest.fixture
def admin(crear_usuario):
    return crear_usuario("andres", ROL_ADMINISTRADOR)


def aprobar_todas(usuario):
    from django.utils import timezone

    Homologacion.objects.filter(estado=Homologacion.Estado.PROPUESTA).update(
        estado=Homologacion.Estado.APROBADA, aprobado_por=usuario, aprobado_en=timezone.now()
    )


# Retención en la fuente del único pago a proveedor de los libros sintéticos (enero de 2026): 4 % de 500.000.
RETENCION_ENERO = "20000"


@pytest.fixture
def lote_listo(extraidos, admin):
    """Primer lote: propone homologaciones. Se aprueban todas, se registra lo declarado en el formulario 350 de
    enero (C-16) y se transforma otra vez."""
    transformar(fecha_corte=CORTE)
    aprobar_todas(admin)
    registrar_declaracion(periodo="2026-01", valor=RETENCION_ENERO, fuente="350 de prueba", usuario=admin)
    return transformar(fecha_corte=CORTE)


@pytest.fixture
def sin_respaldo(monkeypatch):
    """En pruebas no se corre pg_dump: se registra que se pidió el respaldo."""
    llamadas = []
    monkeypatch.setattr(carga, "respaldar", lambda lote: llamadas.append(lote.pk) or "respaldo-de-prueba")
    return llamadas
