from decimal import Decimal

import pytest
from django.contrib.auth.models import Group

from apps.catalogos.models import CategoriaConcepto, CuentaBancaria, ParametroTributario
from apps.core.models import Empresa

pytestmark = pytest.mark.django_db


def test_empresas_iniciales():
    zeo = Empresa.objects.get(codigo="ZEO")
    jb = Empresa.objects.get(codigo="JB")
    assert zeo.responsable_iva and not jb.responsable_iva


def test_catalogos_iniciales():
    assert set(CategoriaConcepto.objects.values_list("codigo", flat=True)) == {
        "TRANSP",
        "ASIST",
        "EQPO",
        "POSTPRO",
        "FOTOS",
        "VIDEO",
        "ESPACIO",
    }
    assert set(CuentaBancaria.objects.values_list("codigo", flat=True)) == {"BC", "RAPPI"}
    # IVA de 2025 (D-38) y de 2026: la misma tarifa en dos vigencias.
    ivas = ParametroTributario.objects.filter(codigo="IVA").order_by("vigente_desde")
    assert [(p.vigente_desde.year, p.porcentaje) for p in ivas] == [(2025, Decimal("0.19")), (2026, Decimal("0.19"))]


def test_roles(roles):
    contabilidad = Group.objects.get(name="Contabilidad")
    codigos = set(contabilidad.permissions.values_list("codename", flat=True))
    assert "view_proyecto" in codigos
    assert "add_proyecto" not in codigos
    assert "view_proveedordatossensibles" not in codigos
    operacion = set(Group.objects.get(name="Operación").permissions.values_list("codename", flat=True))
    assert "delete_proyecto" not in operacion and "change_proyecto" in operacion


def test_permisos_por_rol_en_api(api_contabilidad):
    assert api_contabilidad.get("/api/v1/empresas/").status_code == 200
