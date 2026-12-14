"""Motor de reglas tributarias: el único lugar del que el control tributario saca tarifas, UVT y umbrales.

- Reglas propias del módulo (UVT, umbrales, retención de IVA, renta, ICA…): `ReglaTributaria`.
- IVA general y retenciones que ya usa la plataforma: `catalogos.ParametroTributario` (no se duplican, CLAUDE.md §4.4).

Una regla aplica a una fecha solo si está vigente ese día (`vigente_desde <= fecha <= vigente_hasta`) y no está
derogada; si hay varias versiones gana la mayor. Nunca se usa la regla de otra vigencia: sin regla, el resultado es
`None` y quien calcula debe decir «falta la regla» en lugar de inventar un valor.
"""

import datetime
from dataclasses import dataclass
from decimal import Decimal

from django.db.models import Q

from apps.catalogos.models import ParametroTributario
from apps.catalogos.services import ParametroNoEncontrado, parametro_vigente

from .models import EstadoRegla, ReglaTributaria

# Códigos de las reglas propias (las filas se cargan en la migración 0002 con su fuente).
UVT = "UVT"
UMBRAL_IVA_BIMESTRAL = "IVA_UMBRAL_BIMESTRAL"  # en UVT (art. 600 E.T.)
RETEIVA_GENERAL = "RETEIVA_GENERAL"  # fracción del IVA (art. 437-1 E.T.)
RENTA_TARIFA = "RENTA_TARIFA"  # tarifa general de renta por tipo de contribuyente
ICA_TARIFA = "ICA_TARIFA"  # por municipio (jurisdicción) y actividad (concepto)
ICA_UMBRAL_BIMESTRAL = "ICA_UMBRAL_BIMESTRAL"  # en UVT (impuesto a cargo del año anterior, Bogotá)
AUTORRETENCION_TARIFA = "AUTORRETENCION_TARIFA"  # por actividad (concepto)

# Reglas que viven en catalogos.ParametroTributario.
DE_CATALOGOS = {
    "IVA_GENERAL": ParametroTributario.Codigo.IVA,
    "RTE_FTE_CLIENTES": ParametroTributario.Codigo.RTE_FTE,
    "RTE_ICA_CLIENTES": ParametroTributario.Codigo.RTE_ICA,
}


@dataclass(frozen=True)
class Regla:
    """Lo que un cálculo necesita saber de una regla para usarla y para explicarla."""

    codigo: str
    nombre: str
    valor: Decimal
    unidad: str
    vigente_desde: datetime.date
    vigente_hasta: datetime.date | None
    fuente: str
    url: str
    estado: str
    version: int
    id: int | None = None

    @property
    def por_validar(self) -> bool:
        return self.estado != EstadoRegla.VERIFICADA

    def explicar(self) -> dict:
        return {
            "codigo": self.codigo,
            "nombre": self.nombre,
            "valor": self.valor,
            "unidad": self.unidad,
            "vigente_desde": self.vigente_desde,
            "vigente_hasta": self.vigente_hasta,
            "fuente": self.fuente,
            "url": self.url,
            "estado": self.estado,
            "version": self.version,
        }


def _desde_modelo(r: ReglaTributaria) -> Regla:
    return Regla(
        codigo=r.codigo,
        nombre=r.nombre,
        valor=r.valor,
        unidad=r.unidad,
        vigente_desde=r.vigente_desde,
        vigente_hasta=r.vigente_hasta,
        fuente=r.fuente_normativa,
        url=r.url_fuente,
        estado=r.estado,
        version=r.version,
        id=r.pk,
    )


def regla(
    codigo: str, fecha: datetime.date, *, concepto: str = "", jurisdiccion: str = "", tipo_contribuyente: str = ""
) -> Regla | None:
    """La regla `codigo` vigente en `fecha` o `None`. Si se pide un tipo de contribuyente, sirve la regla de ese tipo
    o una general (tipo vacío); la específica gana."""
    if codigo in DE_CATALOGOS:
        return _de_catalogos(codigo, fecha)
    qs = (
        ReglaTributaria.objects.filter(
            codigo=codigo,
            concepto=concepto,
            jurisdiccion__iexact=jurisdiccion,
            vigente_desde__lte=fecha,
        )
        .filter(Q(vigente_hasta__isnull=True) | Q(vigente_hasta__gte=fecha))
        .exclude(estado=EstadoRegla.DEROGADA)
        .filter(tipo_contribuyente__in=[tipo_contribuyente, ""])
    )
    candidatas = sorted(qs, key=lambda r: (r.tipo_contribuyente == tipo_contribuyente, r.vigente_desde, r.version))
    return _desde_modelo(candidatas[-1]) if candidatas else None


def _de_catalogos(codigo: str, fecha: datetime.date) -> Regla | None:
    try:
        p = parametro_vigente(DE_CATALOGOS[codigo], fecha)
    except ParametroNoEncontrado:
        return None
    # El IVA general (art. 468 E.T.) es la tarifa que ya usa la facturación; las retenciones de clientes siguen
    # por confirmar con la contadora (P-80, D-38), así que salen «por validar».
    verificada = codigo == "IVA_GENERAL"
    return Regla(
        codigo=codigo,
        nombre=p.get_codigo_display(),
        valor=p.porcentaje,
        unidad=ReglaTributaria.Unidad.PORCENTAJE,
        vigente_desde=p.vigente_desde,
        vigente_hasta=p.vigente_hasta,
        fuente=p.notas or "Parámetros tributarios de la plataforma",
        url="",
        estado=EstadoRegla.VERIFICADA if verificada else EstadoRegla.POR_VALIDAR,
        version=1,
    )


def valor_uvt(anio: int) -> Regla | None:
    """La UVT del año (la fija la DIAN cada año por resolución, art. 868 E.T.)."""
    return regla(UVT, datetime.date(anio, 1, 1))


def en_pesos(uvts: Decimal, anio: int) -> Decimal | None:
    """`uvts` UVT del año `anio` en pesos, o `None` si no hay UVT cargada para ese año."""
    u = valor_uvt(anio)
    return None if u is None else (uvts * u.valor).quantize(Decimal("1"))


def vigentes(fecha: datetime.date) -> list[Regla]:
    """Todas las reglas vigentes en `fecha` (para mostrar «qué reglas usa el sistema»)."""
    qs = (
        ReglaTributaria.objects.filter(vigente_desde__lte=fecha)
        .filter(Q(vigente_hasta__isnull=True) | Q(vigente_hasta__gte=fecha))
        .exclude(estado=EstadoRegla.DEROGADA)
    )
    ultimas: dict[tuple, ReglaTributaria] = {}
    for r in qs:
        clave = (r.codigo, r.concepto, r.jurisdiccion.lower(), r.tipo_contribuyente)
        if clave not in ultimas or (r.vigente_desde, r.version) > (
            ultimas[clave].vigente_desde,
            ultimas[clave].version,
        ):
            ultimas[clave] = r
    propias = [_desde_modelo(r) for r in sorted(ultimas.values(), key=lambda r: (r.impuesto, r.codigo))]
    externas = [r for c in DE_CATALOGOS if (r := _de_catalogos(c, fecha))]
    return externas + propias
