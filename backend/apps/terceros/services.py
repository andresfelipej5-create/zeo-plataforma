"""Reglas de clientes y proveedores: normalización y validación del documento de identidad."""

import re

from .models import TipoDocumento

# Pesos oficiales de la DIAN para el dígito de verificación del NIT (de derecha a izquierda).
_PESOS_DV = (3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71)
_TIPOS_NUMERICOS = {TipoDocumento.NIT, TipoDocumento.CC, TipoDocumento.CE}


class DocumentoInvalido(ValueError):
    """Error de validación del documento; `campo` indica a qué campo del formulario se refiere."""

    def __init__(self, campo: str, mensaje: str):
        super().__init__(mensaje)
        self.campo = campo
        self.mensaje = mensaje


def normalizar_nombre(nombre: str) -> str:
    """Quita espacios sobrantes: '  Fusion   Films ' → 'Fusion Films'."""
    return " ".join((nombre or "").split())


def normalizar_documento(tipo: str, numero: str) -> str:
    """Quita puntos, espacios y guiones. '900.123.456' → '900123456'. El pasaporte conserva letras."""
    numero = (numero or "").strip().upper()
    if tipo == TipoDocumento.PASAPORTE:
        return re.sub(r"[^0-9A-Z]", "", numero)
    return re.sub(r"[\s.\-,]", "", numero)


def calcular_dv_nit(numero: str) -> str:
    """Dígito de verificación de un NIT según el algoritmo de la DIAN (módulo 11)."""
    if not numero.isdigit() or len(numero) > len(_PESOS_DV):
        raise DocumentoInvalido("numero_documento", "El NIT debe tener solo números (máximo 15).")
    suma = sum(int(d) * p for d, p in zip(reversed(numero), _PESOS_DV, strict=False))
    residuo = suma % 11
    return str(residuo if residuo in (0, 1) else 11 - residuo)


def validar_documento(tipo: str, numero: str, dv: str) -> tuple[str, str]:
    """Valida y normaliza (numero, dv). Todos los campos son opcionales, pero deben ser coherentes.

    - Si hay número, debe haber tipo.
    - NIT, CC y CE: solo números.
    - DV solo aplica al NIT. Si el NIT viene sin DV, se calcula; si viene con DV, debe coincidir.
    """
    numero = normalizar_documento(tipo, numero)
    dv = (dv or "").strip()

    if not numero:
        if dv:
            raise DocumentoInvalido("digito_verificacion", "Escriba el número de documento antes del dígito.")
        return "", ""
    if not tipo:
        raise DocumentoInvalido("tipo_documento", "Indique el tipo de documento.")
    if tipo in _TIPOS_NUMERICOS and not numero.isdigit():
        raise DocumentoInvalido("numero_documento", "El número de documento debe tener solo números.")
    if tipo != TipoDocumento.NIT:
        if dv:
            raise DocumentoInvalido("digito_verificacion", "El dígito de verificación solo aplica al NIT.")
        return numero, ""

    esperado = calcular_dv_nit(numero)
    if dv and dv != esperado:
        raise DocumentoInvalido(
            "digito_verificacion", f"El dígito de verificación no corresponde a este NIT (debería ser {esperado})."
        )
    return numero, esperado
