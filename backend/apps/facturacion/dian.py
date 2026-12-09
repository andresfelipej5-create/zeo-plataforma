"""Lectura del .zip de la factura electrónica de la DIAN (E5-3, T-53). Funciones puras: no tocan la base.

Lo que la DIAN (o el proveedor tecnológico) le envía al cliente es un .zip con el PDF (representación gráfica) y un
XML. Ese XML suele ser un `AttachedDocument` (UBL 2.1, anexo técnico de la DIAN) que lleva dentro, como texto, la
factura (`Invoice`) y la respuesta de validación de la DIAN (`ApplicationResponse`). A veces el .zip trae la
`Invoice` directamente. Aquí se leen los dos casos.

Seguridad (el archivo viene de afuera):
- Se lee en memoria, nunca se extrae al disco (no hay rutas que puedan escaparse).
- Límites de tamaño del .zip, de cada archivo y de la relación de compresión (bombas zip).
- Se rechaza cualquier XML con DOCTYPE o ENTITY (entidades externas y "billion laughs"); ElementTree no resuelve
  entidades externas y el resto se corta antes de leer.
"""

import datetime
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from decimal import Decimal, InvalidOperation

MAX_ZIP = 10 * 1024 * 1024  # 10 MB: un .zip de factura pesa unos pocos cientos de KB
MAX_ARCHIVO = 10 * 1024 * 1024
MAX_ARCHIVOS = 20
MAX_COMPRESION = 100  # un XML se comprime ~10:1; más de 100:1 es sospechoso

NS = {
    "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
}
RAIZ = "urn:oasis:names:specification:ubl:schema:xsd:{}-2"

# Códigos de tributos de la DIAN (tabla 13.2.2 del anexo técnico).
IVA = "01"
RETENCIONES = {"05": "ReteIVA", "06": "ReteFuente", "07": "ReteICA"}
# ApplicationResponse: 02 = documento validado por la DIAN.
VALIDADO = "02"


class ErrorArchivoDian(Exception):
    """El archivo no se puede leer como factura electrónica. El mensaje se muestra tal cual a la persona."""


def _seguro(datos: bytes) -> bytes:
    if re.search(rb"<!\s*(DOCTYPE|ENTITY)", datos, re.IGNORECASE):
        raise ErrorArchivoDian("El XML trae declaraciones que no se aceptan por seguridad (DOCTYPE o ENTITY).")
    return datos


def _parsear(datos: bytes | str) -> ET.Element:
    if isinstance(datos, str):
        # El XML embebido viene como texto: se quita su declaración (que puede decir otra codificación) y se lee
        # como UTF-8.
        datos = re.sub(r"^\s*<\?xml[^>]*\?>", "", datos).encode("utf-8")
    try:
        return ET.fromstring(_seguro(datos))
    except ET.ParseError as error:
        raise ErrorArchivoDian("El XML está dañado o no es un XML válido.") from error


def _tipo(raiz: ET.Element) -> str:
    """'Invoice', 'AttachedDocument', 'CreditNote'… (el nombre del elemento raíz sin el espacio de nombres)."""
    return raiz.tag.rsplit("}", 1)[-1]


def _texto(nodo: ET.Element | None, ruta: str) -> str:
    if nodo is None:
        return ""
    hallado = nodo.find(ruta, NS)
    return (hallado.text or "").strip() if hallado is not None else ""


def _dinero(nodo: ET.Element | None, ruta: str) -> Decimal | None:
    texto = _texto(nodo, ruta)
    if not texto:
        return None
    try:
        return Decimal(texto).quantize(Decimal("0.01"))
    except InvalidOperation as error:
        raise ErrorArchivoDian(f"Un valor de la factura no es un número: «{texto}».") from error


def _fecha(texto: str) -> datetime.date | None:
    try:
        return datetime.date.fromisoformat(texto[:10]) if texto else None
    except ValueError as error:
        raise ErrorArchivoDian(f"Una fecha de la factura no es válida: «{texto}».") from error


def _parte(nodo: ET.Element | None) -> dict:
    """NIT (sin dígito de verificación) y nombre de un emisor o adquiriente."""
    esquema = nodo.find("cac:Party/cac:PartyTaxScheme", NS) if nodo is not None else None
    legal = nodo.find("cac:Party/cac:PartyLegalEntity", NS) if nodo is not None else None
    compania = esquema.find("cbc:CompanyID", NS) if esquema is not None else None
    if compania is None and legal is not None:
        compania = legal.find("cbc:CompanyID", NS)
    nit = re.sub(r"\D", "", (compania.text or "") if compania is not None else "")
    nombre = _texto(esquema, "cbc:RegistrationName") or _texto(legal, "cbc:RegistrationName")
    if not nombre and nodo is not None:
        nombre = _texto(nodo, "cac:Party/cac:PartyName/cbc:Name")
    return {
        "nit": nit,
        "dv": (compania.get("schemeID") or "") if compania is not None else "",
        "nombre": nombre,
    }


def _impuestos(factura: ET.Element) -> tuple[Decimal, Decimal | None, list[dict]]:
    """(IVA total, % de IVA si es uno solo, retenciones informadas)."""
    iva = Decimal("0.00")
    porcentajes: set[Decimal] = set()
    for sub in factura.findall("cac:TaxTotal/cac:TaxSubtotal", NS):
        if _texto(sub, "cac:TaxCategory/cac:TaxScheme/cbc:ID") == IVA:
            iva += _dinero(sub, "cbc:TaxAmount") or Decimal("0.00")
            pct = _texto(sub, "cac:TaxCategory/cbc:Percent")
            if pct:
                porcentajes.add(Decimal(pct))
    retenciones = []
    for total in factura.findall("cac:WithholdingTaxTotal", NS):
        codigo = _texto(total, "cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID")
        retenciones.append(
            {"codigo": codigo, "nombre": RETENCIONES.get(codigo, codigo), "valor": _dinero(total, "cbc:TaxAmount")}
        )
    return iva, (porcentajes.pop() if len(porcentajes) == 1 else None), retenciones


def leer_factura(factura: ET.Element) -> dict:
    """Los datos de una `Invoice` UBL 2.1 de la DIAN."""
    if _tipo(factura) != "Invoice":
        raise ErrorArchivoDian("Se esperaba una factura de venta.")
    emision = _fecha(_texto(factura, "cbc:IssueDate"))
    if emision is None:
        raise ErrorArchivoDian("La factura no tiene fecha de emisión.")
    vence = _fecha(_texto(factura, "cbc:DueDate") or _texto(factura, "cac:PaymentMeans/cbc:PaymentDueDate"))
    totales = factura.find("cac:LegalMonetaryTotal", NS)
    subtotal = _dinero(totales, "cbc:LineExtensionAmount")
    if subtotal is None:
        raise ErrorArchivoDian("La factura no trae el valor antes de impuestos.")
    iva, porcentaje_iva, retenciones = _impuestos(factura)
    lineas = [
        {
            "descripcion": _texto(linea, "cac:Item/cbc:Description"),
            "cantidad": _texto(linea, "cbc:InvoicedQuantity"),
            "valor_unitario": _dinero(linea, "cac:Price/cbc:PriceAmount"),
            "valor": _dinero(linea, "cbc:LineExtensionAmount"),
        }
        for linea in factura.findall("cac:InvoiceLine", NS)
    ]
    return {
        "numero": _texto(factura, "cbc:ID"),
        "cufe": _texto(factura, "cbc:UUID"),
        "tipo_factura": _texto(factura, "cbc:InvoiceTypeCode"),
        "fecha_emision": emision,
        "hora_emision": _texto(factura, "cbc:IssueTime"),
        "fecha_vencimiento": vence,
        "dias_pago": (vence - emision).days if vence and vence >= emision else None,
        "moneda": _texto(factura, "cbc:DocumentCurrencyCode") or "COP",
        "emisor": _parte(factura.find("cac:AccountingSupplierParty", NS)),
        "cliente": _parte(factura.find("cac:AccountingCustomerParty", NS)),
        "subtotal": subtotal,
        "descuentos": _dinero(totales, "cbc:AllowanceTotalAmount") or Decimal("0.00"),
        "iva": iva,
        "porcentaje_iva": porcentaje_iva,
        "total": _dinero(totales, "cbc:TaxInclusiveAmount"),
        "a_pagar": _dinero(totales, "cbc:PayableAmount"),
        "retenciones": retenciones,
        "lineas": lineas,
        "notas": [n.text.strip() for n in factura.findall("cbc:Note", NS) if n.text and n.text.strip()],
    }


def _validacion(adjunto: ET.Element) -> dict:
    """Resultado de la DIAN que viene en el AttachedDocument (ApplicationResponse), si viene."""
    for desc in adjunto.findall(
        "cac:ParentDocumentLineReference/cac:DocumentReference/cac:Attachment/cac:ExternalReference/cbc:Description",
        NS,
    ):
        if not desc.text or "ApplicationResponse" not in desc.text:
            continue
        respuesta = _parsear(desc.text)
        nodo = respuesta.find("cac:DocumentResponse/cac:Response", NS)
        codigo = _texto(nodo, "cbc:ResponseCode")
        return {"validada": codigo == VALIDADO, "codigo": codigo, "mensaje": _texto(nodo, "cbc:Description")}
    return {"validada": None, "codigo": "", "mensaje": ""}


def leer_xml(datos: bytes) -> dict:
    """Lee un XML de la DIAN: `Invoice` directa o `AttachedDocument` con la factura adentro."""
    raiz = _parsear(datos)
    tipo = _tipo(raiz)
    if tipo == "Invoice":
        return {**leer_factura(raiz), "validacion": {"validada": None, "codigo": "", "mensaje": ""}}
    if tipo in ("CreditNote", "DebitNote"):
        raise ErrorArchivoDian("Este archivo es una nota crédito o débito: por ahora solo se cargan facturas de venta.")
    if tipo != "AttachedDocument":
        raise ErrorArchivoDian("Este XML no es una factura electrónica de la DIAN.")
    for desc in raiz.findall("cac:Attachment/cac:ExternalReference/cbc:Description", NS):
        if desc.text and "Invoice" in desc.text:
            factura = _parsear(desc.text)
            if _tipo(factura) in ("CreditNote", "DebitNote"):
                raise ErrorArchivoDian(
                    "Este archivo es una nota crédito o débito: por ahora solo se cargan facturas de venta."
                )
            return {**leer_factura(factura), "validacion": _validacion(raiz)}
    raise ErrorArchivoDian("El XML no trae la factura adentro.")


def leer_zip(contenido: bytes) -> dict:
    """Lee el .zip que manda la DIAN: devuelve los datos de la factura y los nombres del XML y del PDF."""
    if len(contenido) > MAX_ZIP:
        raise ErrorArchivoDian("El archivo pesa más de 10 MB: no parece un .zip de factura.")
    if not zipfile.is_zipfile(io.BytesIO(contenido)):
        raise ErrorArchivoDian("El archivo no es un .zip. Cargue el .zip que llegó con la factura.")
    with zipfile.ZipFile(io.BytesIO(contenido)) as comprimido:
        entradas = [e for e in comprimido.infolist() if not e.is_dir()]
        if len(entradas) > MAX_ARCHIVOS:
            raise ErrorArchivoDian("El .zip trae demasiados archivos para ser una factura.")
        for e in entradas:
            if e.file_size > MAX_ARCHIVO or (e.compress_size and e.file_size / e.compress_size > MAX_COMPRESION):
                raise ErrorArchivoDian("Un archivo del .zip es demasiado grande o está sospechosamente comprimido.")
        xmls = [e for e in entradas if e.filename.lower().endswith(".xml")]
        pdfs = [e for e in entradas if e.filename.lower().endswith(".pdf")]
        if not xmls:
            raise ErrorArchivoDian("El .zip no trae el archivo XML de la factura.")
        errores = []
        for e in xmls:
            # Se lee con tope: aunque el encabezado del .zip mienta sobre el tamaño, no se descomprime de más.
            with comprimido.open(e) as archivo:
                datos = archivo.read(MAX_ARCHIVO + 1)
            if len(datos) > MAX_ARCHIVO:
                raise ErrorArchivoDian("Un archivo del .zip es demasiado grande para ser una factura.")
            try:
                return {
                    **leer_xml(datos),
                    "archivo_xml": e.filename.rsplit("/", 1)[-1],
                    "archivo_pdf": pdfs[0].filename.rsplit("/", 1)[-1] if pdfs else "",
                }
            except ErrorArchivoDian as error:
                errores.append(str(error))
        raise ErrorArchivoDian(errores[0])
