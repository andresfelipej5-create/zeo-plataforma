"""Lectura de la factura electrónica de la DIAN (E5-3, T-53, T-55). Funciones puras: no tocan la base.

Lo que la DIAN (o el proveedor tecnológico) le envía al cliente es un .zip con el PDF (representación gráfica) y un
XML. Ese XML suele ser un `AttachedDocument` (UBL 2.1, anexo técnico 1.9 de la DIAN) que lleva dentro, como texto, la
factura (`Invoice`) y la respuesta de validación de la DIAN (`ApplicationResponse`). A veces llega la `Invoice` sola,
o el .xml suelto sin .zip. Para cargar muchas a la vez (lote), un .zip puede traer varios XML o varios .zip de
factura. Estructura y reglas: `docs/DIAN_FACTURA_XML.md`.

Seguridad (el archivo viene de afuera):
- Se lee en memoria, nunca se extrae al disco (no hay rutas que puedan escaparse).
- Límites de tamaño del .zip, de cada archivo, del total descomprimido y de la relación de compresión (bombas zip).
- Un .zip dentro de otro se lee solo un nivel.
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

# Lote: un .zip con muchas facturas (T-55).
MAX_LOTE = 50 * 1024 * 1024
# Tipo de documento de la DIAN (tabla 13.2.1) → el de la plataforma (`terceros.TipoDocumento`).
TIPOS_DOCUMENTO = {"31": "NIT", "13": "CC", "22": "CE", "41": "PA"}
MAX_LOTE_ARCHIVOS = 500
MAX_LOTE_DESCOMPRIMIDO = 300 * 1024 * 1024

NS = {
    "cbc": "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
    "cac": "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
    "ext": "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2",
    "sts": "dian:gov:co:facturaelectronica:Structures-2-1",
}
RAIZ = "urn:oasis:names:specification:ubl:schema:xsd:{}-2"

# Códigos de tributos de la DIAN (tabla 13.2.2 del anexo técnico).
IVA = "01"
TRIBUTOS = {"02": "Impuesto al consumo departamental", "03": "ICA", "04": "Impuesto nacional al consumo (INC)"}
RETENCIONES = {"05": "ReteIVA", "06": "ReteFuente", "07": "ReteICA"}
# ApplicationResponse: 02 = documento validado por la DIAN; 04 = rechazado (anexo 1.9 §6.5.3).
VALIDADO = "02"
# Notificaciones de línea que no son observaciones (todo bien).
SIN_OBSERVACION = {"", "0", "0000"}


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
    """NIT (sin dígito de verificación), DV, tipo de documento y nombre de un emisor o adquiriente."""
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
        "dv": (compania.get("schemeID") or "").strip() if compania is not None else "",
        # 31 = NIT, 13 = cédula… (tabla 13.2.1). Vacío si no viene.
        "tipo_documento": (compania.get("schemeName") or "").strip() if compania is not None else "",
        "nombre": nombre,
        # Contacto de facturación (sirve para crear el cliente desde la factura, P-87).
        "correo": _texto(nodo, "cac:Party/cac:Contact/cbc:ElectronicMail") if nodo is not None else "",
        "telefono": _texto(nodo, "cac:Party/cac:Contact/cbc:Telephone") if nodo is not None else "",
    }


def _impuestos(factura: ET.Element) -> dict:
    """IVA total, tarifas de IVA, otros tributos cobrados (INC, ICA…) y retenciones informadas.

    Solo los totales de la factura: los mismos tributos se repiten en cada línea y no se suman dos veces.
    """
    iva = Decimal("0.00")
    tarifas: set[Decimal] = set()
    otros: dict[str, Decimal] = {}
    for total in factura.findall("cac:TaxTotal", NS):
        for sub in total.findall("cac:TaxSubtotal", NS):
            codigo = _texto(sub, "cac:TaxCategory/cac:TaxScheme/cbc:ID")
            valor = _dinero(sub, "cbc:TaxAmount") or Decimal("0.00")
            if codigo == IVA:
                iva += valor
                pct = _texto(sub, "cac:TaxCategory/cbc:Percent")
                if pct:
                    try:
                        tarifas.add(Decimal(pct).normalize())
                    except InvalidOperation:
                        pass
            elif valor:
                otros[codigo] = otros.get(codigo, Decimal("0.00")) + valor
    retenciones = []
    for total in factura.findall("cac:WithholdingTaxTotal", NS):
        codigo = _texto(total, "cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID")
        retenciones.append(
            {"codigo": codigo, "nombre": RETENCIONES.get(codigo, codigo), "valor": _dinero(total, "cbc:TaxAmount")}
        )
    return {
        "iva": iva,
        "tarifas_iva": sorted(tarifas),
        "otros_impuestos": [
            {"codigo": c, "nombre": TRIBUTOS.get(c, f"Tributo {c}"), "valor": v} for c, v in sorted(otros.items())
        ],
        "retenciones": retenciones,
    }


def _resolucion(factura: ET.Element) -> dict | None:
    """Resolución de numeración que viene en las extensiones de la DIAN (`sts:InvoiceControl`), si viene."""
    control = factura.find(
        "ext:UBLExtensions/ext:UBLExtension/ext:ExtensionContent/sts:DianExtensions/sts:InvoiceControl", NS
    )
    if control is None:
        return None

    def entero(ruta):
        texto = _texto(control, ruta)
        return int(texto) if texto.isdigit() else None

    try:
        vigente_hasta = _fecha(_texto(control, "sts:AuthorizationPeriod/cbc:EndDate"))
        vigente_desde = _fecha(_texto(control, "sts:AuthorizationPeriod/cbc:StartDate"))
    except ErrorArchivoDian:
        vigente_desde = vigente_hasta = None
    return {
        "numero": _texto(control, "sts:InvoiceAuthorization"),
        "prefijo": _texto(control, "sts:AuthorizedInvoices/sts:Prefix"),
        "desde": entero("sts:AuthorizedInvoices/sts:From"),
        "hasta": entero("sts:AuthorizedInvoices/sts:To"),
        "vigente_desde": vigente_desde,
        "vigente_hasta": vigente_hasta,
    }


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
    impuestos = _impuestos(factura)
    tarifas = impuestos["tarifas_iva"]
    lineas = [
        {
            "descripcion": _texto(linea, "cac:Item/cbc:Description"),
            "cantidad": _texto(linea, "cbc:InvoicedQuantity"),
            "valor_unitario": _dinero(linea, "cac:Price/cbc:PriceAmount"),
            "valor": _dinero(linea, "cbc:LineExtensionAmount"),
        }
        for linea in factura.findall("cac:InvoiceLine", NS)
    ]
    uuid = factura.find("cbc:UUID", NS)
    return {
        "numero": _texto(factura, "cbc:ID"),
        "cufe": _texto(factura, "cbc:UUID"),
        "cufe_esquema": (uuid.get("schemeName") or "") if uuid is not None else "",
        # 1 = producción, 2 = pruebas (anexo §13.2). Una factura de pruebas no tiene efectos legales.
        "ambiente": _texto(factura, "cbc:ProfileExecutionID"),
        "tipo_factura": _texto(factura, "cbc:InvoiceTypeCode"),
        "tipo_operacion": _texto(factura, "cbc:CustomizationID"),
        "fecha_emision": emision,
        "hora_emision": _texto(factura, "cbc:IssueTime"),
        "fecha_vencimiento": vence,
        "dias_pago": (vence - emision).days if vence and vence >= emision else None,
        # 1 = contado, 2 = crédito; medio: 10 efectivo, 42 consignación, 47 transferencia… (tabla 13.3.4)
        "forma_pago": _texto(factura, "cac:PaymentMeans/cbc:ID"),
        "medio_pago": _texto(factura, "cac:PaymentMeans/cbc:PaymentMeansCode"),
        "moneda": _texto(factura, "cbc:DocumentCurrencyCode") or "COP",
        "emisor": _parte(factura.find("cac:AccountingSupplierParty", NS)),
        "cliente": _parte(factura.find("cac:AccountingCustomerParty", NS)),
        "subtotal": subtotal,
        "descuentos": _dinero(totales, "cbc:AllowanceTotalAmount") or Decimal("0.00"),
        "cargos": _dinero(totales, "cbc:ChargeTotalAmount") or Decimal("0.00"),
        "anticipos": _dinero(totales, "cbc:PrepaidAmount") or Decimal("0.00"),
        "iva": impuestos["iva"],
        "porcentaje_iva": tarifas[0].quantize(Decimal("0.01")) if len(tarifas) == 1 else None,
        "tarifas_iva": [t.quantize(Decimal("0.01")) for t in tarifas],
        "otros_impuestos": impuestos["otros_impuestos"],
        "total": _dinero(totales, "cbc:TaxInclusiveAmount"),
        "a_pagar": _dinero(totales, "cbc:PayableAmount"),
        "retenciones": impuestos["retenciones"],
        "lineas": lineas,
        "notas": [n.text.strip() for n in factura.findall("cbc:Note", NS) if n.text and n.text.strip()],
        "resolucion": _resolucion(factura),
        # CUFE que mencionan las otras partes del contenedor: deben ser el mismo (lo revisa el servicio).
        "cufes_contenedor": [],
    }


SIN_VALIDACION = {"validada": None, "codigo": "", "mensaje": "", "notificaciones": []}


def _validacion(adjunto: ET.Element) -> tuple[dict, list[str]]:
    """Resultado de la DIAN que viene en el AttachedDocument (ApplicationResponse), si viene, y los CUFE que el
    contenedor y la respuesta dicen validar."""
    cufes = [
        c.text.strip()
        for c in adjunto.findall("cac:ParentDocumentLineReference/cac:DocumentReference/cbc:UUID", NS)
        if c.text and c.text.strip()
    ]
    for desc in adjunto.findall(
        "cac:ParentDocumentLineReference/cac:DocumentReference/cac:Attachment/cac:ExternalReference/cbc:Description",
        NS,
    ):
        if not desc.text or "ApplicationResponse" not in desc.text:
            continue
        respuesta = _parsear(desc.text)
        documento = respuesta.find("cac:DocumentResponse", NS)
        nodo = documento.find("cac:Response", NS) if documento is not None else None
        codigo = _texto(nodo, "cbc:ResponseCode")
        referido = _texto(documento, "cac:DocumentReference/cbc:UUID")
        if referido:
            cufes.append(referido)
        notificaciones = []
        for linea in documento.findall("cac:LineResponse", NS) if documento is not None else []:
            cod = _texto(linea, "cac:Response/cbc:ResponseCode")
            if cod not in SIN_OBSERVACION:
                notificaciones.append({"codigo": cod, "mensaje": _texto(linea, "cac:Response/cbc:Description")})
        validacion = {
            "validada": codigo == VALIDADO,
            "codigo": codigo,
            "mensaje": _texto(nodo, "cbc:Description"),
            "notificaciones": notificaciones,
        }
        return validacion, cufes
    return dict(SIN_VALIDACION), cufes


def _rechazar_notas(tipo: str) -> None:
    if tipo in ("CreditNote", "DebitNote"):
        raise ErrorArchivoDian("Este archivo es una nota crédito o débito: por ahora solo se cargan facturas de venta.")


def leer_xml(datos: bytes) -> dict:
    """Lee un XML de la DIAN: `Invoice` directa o `AttachedDocument` con la factura adentro."""
    raiz = _parsear(datos)
    tipo = _tipo(raiz)
    if tipo == "Invoice":
        return {**leer_factura(raiz), "validacion": dict(SIN_VALIDACION)}
    _rechazar_notas(tipo)
    if tipo == "ApplicationResponse":
        raise ErrorArchivoDian("Este XML es solo la respuesta de la DIAN; no trae la factura.")
    if tipo != "AttachedDocument":
        raise ErrorArchivoDian("Este XML no es una factura electrónica de la DIAN.")
    for desc in raiz.findall("cac:Attachment/cac:ExternalReference/cbc:Description", NS):
        if desc.text and "Invoice" in desc.text:
            factura = _parsear(desc.text)
            _rechazar_notas(_tipo(factura))
            validacion, cufes = _validacion(raiz)
            return {**leer_factura(factura), "validacion": validacion, "cufes_contenedor": cufes}
    raise ErrorArchivoDian("El XML no trae la factura adentro.")


# --- Archivos ----------------------------------------------------------------------------------------------------


def _es_basura(nombre: str) -> bool:
    """Archivos que agregan los sistemas operativos al comprimir (macOS: __MACOSX/ y ._archivo)."""
    base = nombre.rsplit("/", 1)[-1]
    return nombre.startswith("__MACOSX/") or base.startswith("._") or base.lower() in ("thumbs.db", ".ds_store")


def _base(nombre: str) -> str:
    return nombre.rsplit("/", 1)[-1]


def _parece_xml(contenido: bytes) -> bool:
    inicio = contenido[:200].lstrip(b"\xef\xbb\xbf\xff\xfe\x00 \t\r\n")
    return inicio.startswith(b"<")


def _abrir_zip(contenido: bytes, max_archivos: int) -> tuple[zipfile.ZipFile, list[zipfile.ZipInfo]]:
    if not zipfile.is_zipfile(io.BytesIO(contenido)):
        raise ErrorArchivoDian("El archivo no es un .zip. Cargue el .zip que llegó con la factura.")
    comprimido = zipfile.ZipFile(io.BytesIO(contenido))
    entradas = [e for e in comprimido.infolist() if not e.is_dir() and not _es_basura(e.filename)]
    if len(entradas) > max_archivos:
        comprimido.close()
        raise ErrorArchivoDian("El .zip trae demasiados archivos.")
    for e in entradas:
        if e.file_size > MAX_ARCHIVO or (e.compress_size and e.file_size / e.compress_size > MAX_COMPRESION):
            comprimido.close()
            raise ErrorArchivoDian("Un archivo del .zip es demasiado grande o está sospechosamente comprimido.")
    return comprimido, entradas


def _leer_entrada(comprimido: zipfile.ZipFile, entrada: zipfile.ZipInfo) -> bytes:
    # Se lee con tope: aunque el encabezado del .zip mienta sobre el tamaño, no se descomprime de más.
    with comprimido.open(entrada) as archivo:
        datos = archivo.read(MAX_ARCHIVO + 1)
    if len(datos) > MAX_ARCHIVO:
        raise ErrorArchivoDian("Un archivo del .zip es demasiado grande para ser una factura.")
    return datos


def leer_zip(contenido: bytes) -> dict:
    """Lee el .zip que manda la DIAN (una factura): devuelve sus datos y los nombres del XML y del PDF."""
    if len(contenido) > MAX_ZIP:
        raise ErrorArchivoDian("El archivo pesa más de 10 MB: no parece un .zip de factura.")
    comprimido, entradas = _abrir_zip(contenido, MAX_ARCHIVOS)
    with comprimido:
        xmls = [e for e in entradas if e.filename.lower().endswith(".xml")]
        pdfs = [e for e in entradas if e.filename.lower().endswith(".pdf")]
        if not xmls:
            raise ErrorArchivoDian("El .zip no trae el archivo XML de la factura.")
        errores = []
        for e in xmls:
            datos = _leer_entrada(comprimido, e)
            try:
                return {
                    **leer_xml(datos),
                    "archivo_xml": _base(e.filename),
                    "archivo_pdf": _base(pdfs[0].filename) if pdfs else "",
                }
            except ErrorArchivoDian as error:
                errores.append(str(error))
        raise ErrorArchivoDian(errores[0])


def leer_archivo(contenido: bytes, nombre: str = "") -> dict:
    """Una factura: el .zip de la DIAN o el .xml suelto (así lo descarga la Solución Gratuita de la DIAN)."""
    if len(contenido) > MAX_ZIP:
        raise ErrorArchivoDian("El archivo pesa más de 10 MB: no parece una factura.")
    if zipfile.is_zipfile(io.BytesIO(contenido)):
        return leer_zip(contenido)
    if nombre.lower().endswith(".xml") or _parece_xml(contenido):
        return {**leer_xml(contenido), "archivo_xml": _base(nombre) or "factura.xml", "archivo_pdf": ""}
    raise ErrorArchivoDian("El archivo no es un .zip ni un .xml de factura. Cargue el .zip o el .xml de la DIAN.")


def leer_lote(contenido: bytes, nombre: str = "") -> dict:
    """Varias facturas a la vez (T-55): un .zip con uno o varios XML, o con varios .zip de factura (un nivel).

    Devuelve `facturas` (una por XML: `archivo`, `factura` o `error`, sin detener el resto) e `ignorados` (PDF y
    otros archivos que no son facturas). Un .xml suelto también sirve (lote de una).
    """
    if len(contenido) > MAX_LOTE:
        raise ErrorArchivoDian("El archivo pesa más de 50 MB. Divida las facturas en varios .zip.")
    if not zipfile.is_zipfile(io.BytesIO(contenido)):
        if nombre.lower().endswith(".xml") or _parece_xml(contenido):
            return {"facturas": [_leer_uno(_base(nombre) or "factura.xml", contenido)], "ignorados": []}
        raise ErrorArchivoDian("El archivo no es un .zip ni un .xml de factura.")

    facturas: list[dict] = []
    ignorados: list[str] = []
    descomprimido = 0

    def recorrer(datos: bytes, prefijo: str, nivel: int) -> None:
        nonlocal descomprimido
        comprimido, entradas = _abrir_zip(datos, MAX_LOTE_ARCHIVOS)
        with comprimido:
            for e in entradas:
                ruta = f"{prefijo}{e.filename}"
                bajo = e.filename.lower()
                if not (bajo.endswith(".xml") or bajo.endswith(".zip")):
                    ignorados.append(ruta)
                    continue
                if len(facturas) >= MAX_LOTE_ARCHIVOS:
                    raise ErrorArchivoDian(f"El .zip trae más de {MAX_LOTE_ARCHIVOS} facturas. Divídalo en varios.")
                descomprimido += e.file_size
                if descomprimido > MAX_LOTE_DESCOMPRIMIDO:
                    raise ErrorArchivoDian("El .zip es demasiado grande al descomprimirlo. Divídalo en varios.")
                interno = _leer_entrada(comprimido, e)
                if bajo.endswith(".zip"):
                    if nivel >= 1:
                        ignorados.append(ruta)
                        continue
                    try:
                        recorrer(interno, f"{ruta}/", nivel + 1)
                    except ErrorArchivoDian as error:
                        facturas.append({"archivo": ruta, "factura": None, "error": str(error)})
                    continue
                facturas.append(_leer_uno(ruta, interno))

    recorrer(contenido, "", 0)
    if not facturas:
        raise ErrorArchivoDian("El .zip no trae ningún archivo XML de factura.")
    return {"facturas": facturas, "ignorados": ignorados}


def leer_varios(archivos: list[tuple[str, bytes]]) -> dict:
    """Una o varias facturas elegidas a la vez: cada archivo puede ser un .xml, el .zip de la DIAN o un .zip con
    muchas (T-55). Junta todo en un solo lote. Con un solo archivo, si no sirve, falla con su mensaje; con varios, el
    archivo que no sirve queda como una fila con error y los demás siguen.
    """
    if not archivos:
        raise ErrorArchivoDian("Elija al menos un archivo .zip o .xml de la DIAN.")
    if sum(len(datos) for _, datos in archivos) > MAX_LOTE:
        raise ErrorArchivoDian("Los archivos pesan más de 50 MB en total. Cárguelos en varias veces.")
    if len(archivos) == 1:
        nombre, datos = archivos[0]
        return leer_lote(datos, nombre)

    facturas: list[dict] = []
    ignorados: list[str] = []
    for nombre, datos in archivos:
        base = _base(nombre) or "archivo"
        try:
            lote = leer_lote(datos, nombre)
        except ErrorArchivoDian as error:
            facturas.append({"archivo": base, "factura": None, "error": str(error)})
            continue
        # Dentro de un .zip las rutas son relativas: se les antepone el nombre del .zip para no confundirlas.
        prefijo = f"{base}/" if zipfile.is_zipfile(io.BytesIO(datos)) else ""
        facturas += [{**f, "archivo": f"{prefijo}{f['archivo']}"} for f in lote["facturas"]]
        ignorados += [f"{prefijo}{i}" for i in lote["ignorados"]]
        if len(facturas) > MAX_LOTE_ARCHIVOS:
            raise ErrorArchivoDian(f"Son más de {MAX_LOTE_ARCHIVOS} facturas. Cárguelas en varias veces.")
    return {"facturas": facturas, "ignorados": ignorados}


def _leer_uno(ruta: str, datos: bytes) -> dict:
    try:
        factura = {**leer_xml(datos), "archivo_xml": _base(ruta), "archivo_pdf": ""}
    except ErrorArchivoDian as error:
        return {"archivo": ruta, "factura": None, "error": str(error)}
    return {"archivo": ruta, "factura": factura, "error": None}
