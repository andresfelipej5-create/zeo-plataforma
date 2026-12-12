"""Perfil tributario: qué obligaciones le corresponden a una empresa y qué datos faltan para saberlo.

Nada se activa solo: un impuesto aplica únicamente si el perfil lo dice. Si falta un dato indispensable, se pide con
un mensaje sencillo (`falta`) en lugar de suponerlo.
"""

from apps.core.models import Empresa

from .models import Impuesto, PerfilTributario

# Códigos de responsabilidades de la casilla 53 del RUT que el módulo reconoce (los demás se guardan tal cual).
RESPONSABILIDADES_RUT = {
    "05": "Impuesto de renta y complementarios, régimen ordinario",
    "07": "Retención en la fuente a título de renta",
    "09": "Retención en la fuente en el impuesto sobre las ventas",
    "13": "Gran contribuyente",
    "14": "Informante de exógena",
    "15": "Autorretenedor",
    "42": "Obligado a llevar contabilidad",
    "47": "Régimen simple de tributación",
    "48": "Impuesto sobre las ventas (IVA)",
    "49": "No responsable de IVA",
    "52": "Facturador electrónico",
}


def perfil_de(empresa: Empresa) -> PerfilTributario:
    """El perfil de la empresa; si no existe todavía, uno sin guardar con los valores por defecto."""
    try:
        return empresa.perfil_tributario
    except PerfilTributario.DoesNotExist:
        return PerfilTributario(empresa=empresa)


def ultimo_digito(empresa: Empresa) -> str:
    numero = "".join(c for c in empresa.numero_documento if c.isdigit())
    return numero[-1] if numero else ""


def dos_ultimos_digitos(empresa: Empresa) -> str:
    numero = "".join(c for c in empresa.numero_documento if c.isdigit())
    return numero[-2:] if len(numero) >= 2 else ""


def tipo_contribuyente(empresa: Empresa, perfil: PerfilTributario) -> str:
    if perfil.gran_contribuyente:
        return "GRAN"
    return empresa.tipo_persona  # JURIDICA o NATURAL


def obligaciones_aplicables(empresa: Empresa, perfil: PerfilTributario | None = None) -> list[dict]:
    """Cada impuesto con `aplica` (sí / no / por_validar), el motivo en palabras sencillas y lo que falta."""
    perfil = perfil or perfil_de(empresa)
    por_validar = set(perfil.campos_por_validar or [])
    resultado = []

    def agregar(impuesto, aplica, motivo, falta=(), campos=()):
        estado = "por_validar" if aplica == "si" and por_validar.intersection(campos) else aplica
        resultado.append({"impuesto": impuesto, "aplica": estado, "motivo": motivo, "falta": list(falta)})

    sin_nit = [] if empresa.numero_documento else ["El NIT (para saber tus fechas de vencimiento)."]

    if perfil.regimen == PerfilTributario.Regimen.SIMPLE:
        agregar(
            Impuesto.RST,
            "si",
            "Estás en el régimen simple: declaras una vez al año y pagas anticipos bimestrales.",
            sin_nit,
            ("regimen",),
        )

    if empresa.responsable_iva:
        falta = list(sin_nit)
        if not perfil.periodicidad_iva:
            falta.append("Si declaras el IVA cada dos meses (bimestral) o cada cuatro (cuatrimestral).")
        agregar(
            Impuesto.IVA, "si", "Eres responsable de IVA: cobras IVA en tus facturas.", falta, ("periodicidad_iva",)
        )
    else:
        agregar(Impuesto.IVA, "no", "No eres responsable de IVA: tus cobros no llevan IVA.")

    if perfil.agente_retenedor:
        agregar(
            Impuesto.RETEFUENTE,
            "si",
            "Eres agente de retención: declaras cada mes lo que les retienes a otros.",
            sin_nit,
            ("agente_retenedor",),
        )
    else:
        agregar(Impuesto.RETEFUENTE, "no", "No estás marcado como agente de retención.")

    if perfil.autorretenedor:
        falta = [] if perfil.actividad_economica else ["La actividad económica (código CIIU) para saber la tarifa."]
        agregar(
            Impuesto.AUTORRETENCION,
            "si",
            "Eres autorretenedor de renta: se declara con la retención en la fuente del mes.",
            falta,
            ("autorretenedor", "actividad_economica"),
        )

    if empresa.tipo_persona == Empresa.TipoPersona.JURIDICA:
        agregar(Impuesto.RENTA, "si", "Las sociedades declaran renta cada año.", sin_nit, ("regimen",))
    else:
        agregar(
            Impuesto.RENTA,
            "por_validar",
            "Una persona natural declara renta solo si supera los topes del año (ingresos, patrimonio, consumos…). "
            "Confírmalo con tu contador.",
            sin_nit,
        )

    if perfil.responsable_ica:
        falta = []
        if not perfil.municipio_ica:
            falta.append("El municipio donde declaras ICA.")
        if not perfil.periodicidad_ica:
            falta.append("Si declaras ICA cada dos meses o una vez al año.")
        if not perfil.actividad_economica:
            falta.append("La actividad económica (código CIIU) para saber la tarifa.")
        agregar(
            Impuesto.ICA,
            "si",
            "Declaras el impuesto de industria y comercio en tu municipio.",
            falta,
            ("responsable_ica", "municipio_ica", "periodicidad_ica", "actividad_economica"),
        )
    else:
        agregar(Impuesto.ICA, "no", "No estás marcado como responsable de ICA.")

    if perfil.agente_reteica:
        agregar(
            Impuesto.RETEICA,
            "si",
            "Eres agente de retención de ICA: declaras lo que les retienes a otros por ICA.",
            [] if perfil.municipio_ica else ["El municipio donde eres agente de retención de ICA."],
            ("agente_reteica",),
        )

    if perfil.responsable_inc:
        agregar(Impuesto.INC, "si", "Cobras impuesto al consumo: se declara en las mismas fechas que el IVA bimestral.")
    return resultado


def aplica(empresa: Empresa, impuesto: str, perfil: PerfilTributario | None = None) -> bool:
    return any(o["impuesto"] == impuesto and o["aplica"] != "no" for o in obligaciones_aplicables(empresa, perfil))
