"""E5-3 y T-55: cargar la factura electrónica de la DIAN (una o varias).

XML SINTÉTICOS: NIT y nombres inventados (CLAUDE.md §6). Estructura según `docs/DIAN_FACTURA_XML.md`.
"""

import datetime
import io
import json
import zipfile
from decimal import Decimal

import pytest

from apps.core import dian
from apps.core.models import Empresa
from apps.facturacion import services
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.services import calcular_dv_nit
from apps.terceros.tests.factories import ClienteFactory

from .factories import documento

pytestmark = pytest.mark.django_db

DOCS = "/api/v1/documentos-cobro/"
LEER = f"{DOCS}leer-dian/"
LEER_LOTE = f"{DOCS}leer-dian-lote/"
REGISTRAR_LOTE = f"{DOCS}registrar-dian-lote/"
NS = (
    'xmlns="urn:oasis:names:specification:ubl:schema:xsd:{raiz}-2" '
    'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" '
    'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" '
    'xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2" '
    'xmlns:sts="dian:gov:co:facturaelectronica:Structures-2-1"'
)
NIT_CLIENTE = "800111222"  # inventado
NIT_CLIENTE_2 = "800333444"  # inventado
CUFE = "a1b2c3d4" * 12
HOY = datetime.date(2026, 9, 5)


def cufe_n(n: int) -> str:
    return f"{n:096x}"


def factura_xml(
    *,
    nit_emisor,
    numero="ZEO300",
    cufe=CUFE,
    subtotal="1000000.00",
    iva="190000.00",
    total=None,
    nit_cliente=NIT_CLIENTE,
    dv_cliente=None,
    raiz="Invoice",
    moneda="COP",
    ambiente="1",
    otros_impuestos="",
    segunda_tarifa=False,
    resolucion=("ZEO", 1, 5000, "2099-12-31"),
):
    total = total or str(Decimal(subtotal) + Decimal(iva))
    dv_cliente = dv_cliente if dv_cliente is not None else calcular_dv_nit(nit_cliente)
    dv_emisor = calcular_dv_nit(nit_emisor) if nit_emisor.isdigit() else ""
    extension = ""
    if resolucion:
        prefijo, desde, hasta, vence = resolucion
        extension = f"""<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent><sts:DianExtensions>
    <sts:InvoiceControl><sts:InvoiceAuthorization>18760000000001</sts:InvoiceAuthorization>
      <sts:AuthorizationPeriod><cbc:StartDate>2025-01-01</cbc:StartDate><cbc:EndDate>{vence}</cbc:EndDate>
      </sts:AuthorizationPeriod>
      <sts:AuthorizedInvoices><sts:Prefix>{prefijo}</sts:Prefix><sts:From>{desde}</sts:From><sts:To>{hasta}</sts:To>
      </sts:AuthorizedInvoices></sts:InvoiceControl>
  </sts:DianExtensions></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions>"""
    tarifa2 = (
        """<cac:TaxSubtotal><cbc:TaxableAmount>0</cbc:TaxableAmount><cbc:TaxAmount>0.00</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>5.00</cbc:Percent>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>"""
        if segunda_tarifa
        else ""
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<{raiz} {NS.format(raiz=raiz)}>
  {extension}
  <cbc:CustomizationID>10</cbc:CustomizationID>
  <cbc:ProfileExecutionID>{ambiente}</cbc:ProfileExecutionID>
  <cbc:ID>{numero}</cbc:ID>
  <cbc:UUID schemeName="CUFE-SHA384">{cufe}</cbc:UUID>
  <cbc:IssueDate>2026-09-01</cbc:IssueDate>
  <cbc:IssueTime>10:15:00-05:00</cbc:IssueTime>
  <cbc:DueDate>2026-10-31</cbc:DueDate>
  <cbc:InvoiceTypeCode>01</cbc:InvoiceTypeCode>
  <cbc:Note>Sesión de fotos de prueba</cbc:Note>
  <cbc:Note>OC 123</cbc:Note>
  <cbc:DocumentCurrencyCode>{moneda}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyTaxScheme>
    <cbc:RegistrationName>EMISOR DE PRUEBA</cbc:RegistrationName>
    <cbc:CompanyID schemeID="{dv_emisor}" schemeName="31">{nit_emisor}</cbc:CompanyID>
  </cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyTaxScheme>
    <cbc:RegistrationName>CLIENTE INVENTADO SAS</cbc:RegistrationName>
    <cbc:CompanyID schemeID="{dv_cliente}" schemeName="31">{nit_cliente}</cbc:CompanyID>
  </cac:PartyTaxScheme>
  <cac:Contact><cbc:Telephone>6010000000</cbc:Telephone>
    <cbc:ElectronicMail>facturas@inventado.test</cbc:ElectronicMail></cac:Contact>
  </cac:Party></cac:AccountingCustomerParty>
  <cac:PaymentMeans><cbc:ID>2</cbc:ID><cbc:PaymentMeansCode>42</cbc:PaymentMeansCode></cac:PaymentMeans>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="COP">{iva}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="COP">{subtotal}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="COP">{iva}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>19.00</cbc:Percent>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
    {tarifa2}
  </cac:TaxTotal>
  {otros_impuestos}
  <cac:WithholdingTaxTotal>
    <cbc:TaxAmount currencyID="COP">40000.00</cbc:TaxAmount>
    <cac:TaxSubtotal><cbc:TaxAmount currencyID="COP">40000.00</cbc:TaxAmount>
      <cac:TaxCategory><cac:TaxScheme><cbc:ID>06</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
  </cac:WithholdingTaxTotal>
  <cac:LegalMonetaryTotal>
    <cbc:LineExtensionAmount currencyID="COP">{subtotal}</cbc:LineExtensionAmount>
    <cbc:TaxExclusiveAmount currencyID="COP">{subtotal}</cbc:TaxExclusiveAmount>
    <cbc:TaxInclusiveAmount currencyID="COP">{total}</cbc:TaxInclusiveAmount>
    <cbc:PayableAmount currencyID="COP">{total}</cbc:PayableAmount>
  </cac:LegalMonetaryTotal>
  <cac:InvoiceLine>
    <cbc:ID>1</cbc:ID>
    <cbc:InvoicedQuantity unitCode="94">1</cbc:InvoicedQuantity>
    <cbc:LineExtensionAmount currencyID="COP">{subtotal}</cbc:LineExtensionAmount>
    <cac:WithholdingTaxTotal><cbc:TaxAmount currencyID="COP">40000.00</cbc:TaxAmount>
      <cac:TaxSubtotal><cbc:TaxAmount currencyID="COP">40000.00</cbc:TaxAmount>
      <cac:TaxCategory><cac:TaxScheme><cbc:ID>06</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
    </cac:WithholdingTaxTotal>
    <cac:Item><cbc:Description>Fotografía publicitaria</cbc:Description></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="COP">{subtotal}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</{raiz}>"""


def respuesta_xml(codigo="02", cufe=CUFE, notificaciones=()):
    lineas = "".join(
        f"""<cac:LineResponse><cac:LineReference><cbc:LineID>{i}</cbc:LineID></cac:LineReference>
      <cac:Response><cbc:ResponseCode>{cod}</cbc:ResponseCode><cbc:Description>{msg}</cbc:Description></cac:Response>
    </cac:LineResponse>"""
        for i, (cod, msg) in enumerate(notificaciones, 1)
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<ApplicationResponse {NS.format(raiz="ApplicationResponse")}>
  <cac:DocumentResponse>
    <cac:Response>
      <cbc:ResponseCode>{codigo}</cbc:ResponseCode>
      <cbc:Description>Documento validado por la DIAN</cbc:Description>
    </cac:Response>
    <cac:DocumentReference><cbc:ID>ZEO300</cbc:ID><cbc:UUID schemeName="CUFE-SHA384">{cufe}</cbc:UUID>
    </cac:DocumentReference>
    {lineas}
  </cac:DocumentResponse>
</ApplicationResponse>"""


def adjunto_xml(factura: str, validacion: str = "02", cufe_respuesta=None, notificaciones=()) -> str:
    def cdata(texto):
        return f"<![CDATA[{texto}]]>"

    cufe_ref = cufe_respuesta or _cufe_de(factura)
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<AttachedDocument {NS.format(raiz="AttachedDocument")}>
  <cbc:ID>ADJ-1</cbc:ID>
  <cac:Attachment><cac:ExternalReference>
    <cbc:MimeCode>text/xml</cbc:MimeCode>
    <cbc:Description>{cdata(factura)}</cbc:Description>
  </cac:ExternalReference></cac:Attachment>
  <cac:ParentDocumentLineReference><cac:DocumentReference>
    <cbc:UUID schemeName="CUFE-SHA384">{cufe_ref}</cbc:UUID>
    <cac:Attachment><cac:ExternalReference>
    <cbc:Description>{cdata(respuesta_xml(validacion, cufe_ref, notificaciones))}</cbc:Description>
  </cac:ExternalReference></cac:Attachment></cac:DocumentReference></cac:ParentDocumentLineReference>
</AttachedDocument>"""


def _cufe_de(factura: str) -> str:
    return factura.split('schemeName="CUFE-SHA384">', 1)[1].split("<", 1)[0]


def zip_con(archivos: dict[str, str | bytes]) -> bytes:
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as z:
        for nombre, contenido in archivos.items():
            z.writestr(nombre, contenido)
    return salida.getvalue()


@pytest.fixture
def nit_zeo():
    zeo = Empresa.objects.get(codigo="ZEO")
    if not zeo.numero_documento:
        zeo.numero_documento = "900123456"  # inventado
        zeo.save(update_fields=["numero_documento"])
    return zeo.numero_documento


@pytest.fixture
def cliente():
    return ClienteFactory(numero_documento=NIT_CLIENTE)


def zip_dian(nit_zeo, **kwargs) -> bytes:
    return zip_con({"ad0900.xml": adjunto_xml(factura_xml(nit_emisor=nit_zeo, **kwargs)), "fv0900.pdf": b"%PDF-1.4"})


def revisar(contenido: bytes, nombre="factura.zip") -> dict:
    return services.revisar_lectura(dian.leer_archivo(contenido, nombre), hoy=HOY)


# --- Lectura del archivo -----------------------------------------------------------------------------------------


def test_lee_attached_document_con_validacion(nit_zeo):
    f = dian.leer_zip(zip_dian(nit_zeo))
    assert (f["numero"], f["cufe"], f["ambiente"]) == ("ZEO300", CUFE, "1")
    assert f["fecha_emision"] == datetime.date(2026, 9, 1)
    assert (f["fecha_vencimiento"], f["dias_pago"]) == (datetime.date(2026, 10, 31), 60)
    assert (f["subtotal"], f["iva"], f["total"]) == (
        Decimal("1000000.00"),
        Decimal("190000.00"),
        Decimal("1190000.00"),
    )
    assert f["porcentaje_iva"] == Decimal("19.00")
    assert f["otros_impuestos"] == []
    # La retención se repite en la línea: se cuenta una sola vez.
    assert f["retenciones"] == [{"codigo": "06", "nombre": "ReteFuente", "valor": Decimal("40000.00")}]
    assert f["cliente"] == {
        "nit": NIT_CLIENTE,
        "dv": calcular_dv_nit(NIT_CLIENTE),
        "tipo_documento": "31",
        "nombre": "CLIENTE INVENTADO SAS",
        "correo": "facturas@inventado.test",
        "telefono": "6010000000",
    }
    assert (f["forma_pago"], f["medio_pago"]) == ("2", "42")
    assert f["lineas"][0]["descripcion"] == "Fotografía publicitaria"
    assert f["notas"] == ["Sesión de fotos de prueba", "OC 123"]
    assert f["validacion"]["validada"] is True
    assert f["resolucion"]["prefijo"] == "ZEO" and f["resolucion"]["hasta"] == 5000
    assert f["cufes_contenedor"] == [CUFE, CUFE]
    assert (f["archivo_xml"], f["archivo_pdf"]) == ("ad0900.xml", "fv0900.pdf")


def test_lee_invoice_directa_sin_validacion():
    f = dian.leer_zip(zip_con({"carpeta/fv.xml": factura_xml(nit_emisor="900123456")}))
    assert f["numero"] == "ZEO300"
    assert f["validacion"]["validada"] is None
    assert f["archivo_pdf"] == ""


def test_acepta_el_xml_suelto_sin_zip(nit_zeo):
    contenido = adjunto_xml(factura_xml(nit_emisor=nit_zeo)).encode()
    f = dian.leer_archivo(contenido, "carpeta/ad0900.xml")
    assert (f["numero"], f["archivo_xml"], f["archivo_pdf"]) == ("ZEO300", "ad0900.xml", "")
    # Sin nombre también: se reconoce por el contenido (con BOM incluido).
    assert dian.leer_archivo(b"\xef\xbb\xbf" + contenido)["numero"] == "ZEO300"


def test_notificaciones_de_la_dian_se_leen_y_no_bloquean(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    xml = adjunto_xml(
        factura_xml(nit_emisor=nit_zeo), notificaciones=[("0000", "0"), ("RUT01", "La validación del RUT…")]
    )
    r = revisar(zip_con({"ad.xml": xml}))
    assert r["factura"]["validacion"]["notificaciones"] == [{"codigo": "RUT01", "mensaje": "La validación del RUT…"}]
    assert r["bloqueos"] == []


@pytest.mark.parametrize(
    ("contenido", "mensaje"),
    [
        (b"no soy un zip", "no es un .zip"),
        (zip_con({"fv.pdf": b"%PDF"}), "no trae el archivo XML"),
        (zip_con({"nc.xml": factura_xml(nit_emisor="1", raiz="CreditNote")}), "nota crédito"),
        (zip_con({"x.xml": "<a><b>"}), "dañado"),
        (
            zip_con({"x.xml": '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY e "x">]><a>&e;</a>'}),
            "DOCTYPE",
        ),
        (zip_con({"x.xml": "<Otra/>"}), "no es una factura"),
        (zip_con({"r.xml": respuesta_xml()}), "solo la respuesta de la DIAN"),
    ],
)
def test_archivos_que_no_se_aceptan(contenido, mensaje):
    with pytest.raises(dian.ErrorArchivoDian, match=mensaje):
        dian.leer_zip(contenido)


def test_un_pdf_suelto_no_es_factura():
    with pytest.raises(dian.ErrorArchivoDian, match=r"no es un \.zip ni un \.xml"):
        dian.leer_archivo(b"%PDF-1.4", "factura.pdf")


def test_entidades_dentro_de_la_factura_embebida_tambien_se_rechazan():
    malo = '<!DOCTYPE Invoice [<!ENTITY e SYSTEM "file:///etc/passwd">]><Invoice/>'
    with pytest.raises(dian.ErrorArchivoDian, match="DOCTYPE"):
        dian.leer_zip(zip_con({"ad.xml": adjunto_xml(malo, cufe_respuesta=CUFE)}))


def test_bomba_zip_se_rechaza():
    with pytest.raises(dian.ErrorArchivoDian, match="comprimido|grande"):
        dian.leer_zip(zip_con({"x.xml": b"0" * (5 * 1024 * 1024)}))


def test_demasiados_archivos():
    with pytest.raises(dian.ErrorArchivoDian, match="demasiados"):
        dian.leer_zip(zip_con({f"{i}.txt": "x" for i in range(dian.MAX_ARCHIVOS + 1)}))


# --- Comparación con la plataforma -------------------------------------------------------------------------------


def test_revision_sin_bloqueos_sugiere_el_trabajo(nit_zeo, cliente):
    justo = ProyectoFactory(cliente=cliente, valor_neto=1000000)
    otro = ProyectoFactory(cliente=cliente, valor_neto=3000000)
    r = revisar(zip_dian(nit_zeo))
    assert r["bloqueos"] == []
    assert r["avisos"] == []
    p = r["plataforma"]
    assert (p["empresa"], p["numero"], p["cliente"]["id"]) == ("ZEO", "ZEO300", cliente.pk)
    assert p["iva_calculado"] == p["iva_a_registrar"] == Decimal("190000.00")
    assert [x["id"] for x in p["proyectos"]] == [justo.pk, otro.pk]
    assert p["proyectos"][0]["coincide"] is True


def test_lo_ya_facturado_se_descuenta_de_la_sugerencia(nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente, valor_neto=2000000)
    documento(proyecto, subtotal="1000000")
    fila = revisar(zip_dian(nit_zeo))["plataforma"]["proyectos"][0]
    assert (fila["facturado"], fila["por_facturar"], fila["coincide"]) == (
        Decimal("1000000.00"),
        Decimal("1000000.00"),
        True,
    )


def test_iva_fuera_de_la_tolerancia_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    r = revisar(zip_dian(nit_zeo, iva="189994.00"))  # $6 menos
    assert any("IVA" in b for b in r["bloqueos"])


def test_iva_redondeado_a_la_decena_se_acepta_con_aviso(nit_zeo, cliente):
    """P-83: subtotal 1.000.030 → IVA calculado 190.005,70; la DIAN lo aproximó a 190.010 (dentro de ±5)."""
    ProyectoFactory(cliente=cliente, valor_neto=1000030)
    r = revisar(zip_dian(nit_zeo, subtotal="1000030.00", iva="190010.00"))
    assert r["bloqueos"] == []
    p = r["plataforma"]
    assert (p["iva_calculado"], p["iva_a_registrar"], p["total_calculado"]) == (
        Decimal("190005.70"),
        Decimal("190010.00"),
        Decimal("1190040.00"),
    )
    assert any("redondeó el IVA" in a for a in r["avisos"])


def test_total_con_redondeo_de_hasta_dos_pesos_se_acepta(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    r = revisar(zip_dian(nit_zeo, total="1190001.50"))
    assert r["bloqueos"] == []
    assert any("difiere por redondeo" in a for a in r["avisos"])
    r = revisar(zip_dian(nit_zeo, total="1190003.00"))
    assert any("total" in b for b in r["bloqueos"])


def test_ambiente_de_pruebas_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    r = revisar(zip_dian(nit_zeo, ambiente="2"))
    assert any("ambiente de pruebas" in b for b in r["bloqueos"])


def test_validacion_de_otra_factura_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    xml = adjunto_xml(factura_xml(nit_emisor=nit_zeo), cufe_respuesta=cufe_n(7))
    r = revisar(zip_con({"ad.xml": xml}))
    assert any("CUFE no coincide" in b for b in r["bloqueos"])


def test_digito_de_verificacion_incorrecto_avisa(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    malo = str((int(calcular_dv_nit(NIT_CLIENTE)) + 1) % 10)
    r = revisar(zip_dian(nit_zeo, dv_cliente=malo))
    assert any("dígito de verificación del NIT del cliente" in a for a in r["avisos"])
    assert r["bloqueos"] == []


def test_otros_impuestos_y_varias_tarifas_bloquean_con_mensaje_propio(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    inc = """<cac:TaxTotal><cbc:TaxAmount>8000.00</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxAmount>8000.00</cbc:TaxAmount>
      <cac:TaxCategory><cac:TaxScheme><cbc:ID>04</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>
    </cac:TaxTotal>"""
    r = revisar(zip_dian(nit_zeo, otros_impuestos=inc, total="1198000.00"))
    assert any("Impuesto nacional al consumo" in b for b in r["bloqueos"])
    r = revisar(zip_dian(nit_zeo, segunda_tarifa=True))
    assert any("varias tarifas de IVA (5 %, 19 %)" in b for b in r["bloqueos"])


def test_cliente_desconocido_y_emisor_ajeno_bloquean(nit_zeo):
    r = revisar(zip_dian("111222333"))
    assert any("no una empresa de la plataforma" in b for b in r["bloqueos"])
    assert any("Créalo primero" in b for b in r["bloqueos"])


def test_no_validada_por_la_dian_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    contenido = zip_con({"ad.xml": adjunto_xml(factura_xml(nit_emisor=nit_zeo), validacion="04")})
    r = revisar(contenido)
    assert any("no validó" in b for b in r["bloqueos"])


def test_factura_ya_registrada_por_numero_o_cufe(nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente)
    documento(proyecto, numero="300")
    r = revisar(zip_dian(nit_zeo))
    assert r["plataforma"]["ya_registrada"]["numero"] == "ZEO300"
    assert any("ya está registrada" in b for b in r["bloqueos"])


@pytest.mark.parametrize(
    ("numero", "resolucion", "texto"),
    [
        ("ZEO4990", ("ZEO", 1, 5000, "2099-12-31"), "Quedan 10 números"),
        ("ZEO300", ("ZEO", 1, 200, "2099-12-31"), "fuera del rango"),
        ("ZEO300", ("ZEO", 1, 5000, "2026-10-15"), "vence el 15/10/2026"),
        ("ZEO300", ("ZEO", 1, 5000, "2026-08-31"), "después de que venció"),
    ],
)
def test_avisos_de_la_resolucion_de_numeracion(nit_zeo, cliente, numero, resolucion, texto):
    ProyectoFactory(cliente=cliente)
    r = revisar(zip_dian(nit_zeo, numero=numero, resolucion=resolucion))
    assert any(texto in a for a in r["avisos"]), r["avisos"]


# --- Registrar ---------------------------------------------------------------------------------------------------


def test_registrar_con_cufe_y_valores_de_la_dian(cliente):
    proyecto = ProyectoFactory(cliente=cliente)
    datos = {
        "proyecto": proyecto,
        "numero": "ZEO300",
        "fecha_emision": datetime.date(2026, 9, 1),
        "subtotal": Decimal("1000000"),
        "usuario": None,
        "cufe": f"  {CUFE} ",
        "iva_dian": Decimal("190000"),
        "total_dian": Decimal("1190000"),
    }
    doc = services.registrar_documento(**datos)
    assert doc.cufe == CUFE
    with pytest.raises(services.ErrorFacturacion, match="CUFE"):
        services.registrar_documento(**{**datos, "numero": "ZEO301"})
    with pytest.raises(services.ErrorFacturacion, match="IVA"):
        services.registrar_documento(**{**datos, "numero": "ZEO302", "cufe": "", "iva_dian": Decimal("1")})
    with pytest.raises(services.ErrorFacturacion, match="total"):
        services.registrar_documento(**{**datos, "numero": "ZEO303", "cufe": "", "total_dian": Decimal("1")})
    assert DocumentoCobro.objects.count() == 1


def test_registrar_guarda_el_iva_de_la_dian_dentro_de_la_tolerancia(cliente):
    """P-83: la cartera cobra lo que dice la factura de la DIAN."""
    doc = services.registrar_documento(
        proyecto=ProyectoFactory(cliente=cliente),
        numero="ZEO310",
        fecha_emision=datetime.date(2026, 9, 1),
        subtotal=Decimal("1000030"),
        usuario=None,
        iva_dian=Decimal("190010"),
        total_dian=Decimal("1190040"),
    )
    assert (doc.valor_iva, doc.total) == (Decimal("190010.00"), Decimal("1190040.00"))


@pytest.mark.parametrize(
    ("iva_dian", "permitido"),
    [("190000.70", True), ("190005.70", True), ("189995.70", True), ("190005.71", False), ("189995.69", False)],
)
def test_borde_de_la_tolerancia_del_iva(cliente, iva_dian, permitido):
    """Calculado: 1.000.003,70 × 19 % = 190.000,70; se permite hasta ±5,00."""
    datos = {
        "proyecto": ProyectoFactory(cliente=cliente),
        "numero": "ZEO320",
        "fecha_emision": datetime.date(2026, 9, 1),
        "subtotal": Decimal("1000003.70"),
        "usuario": None,
        "iva_dian": Decimal(iva_dian),
    }
    if permitido:
        assert services.registrar_documento(**datos).valor_iva == Decimal(iva_dian)
    else:
        with pytest.raises(services.ErrorFacturacion, match="IVA"):
            services.registrar_documento(**datos)


def test_cufe_unico_en_la_base(cliente):
    from django.db import IntegrityError

    doc = documento(ProyectoFactory(cliente=cliente))
    DocumentoCobro.objects.filter(pk=doc.pk).update(cufe=CUFE)
    otro = documento(ProyectoFactory(cliente=cliente))
    with pytest.raises(IntegrityError):
        DocumentoCobro.objects.filter(pk=otro.pk).update(cufe=CUFE)


def test_cufe_vacio_se_puede_repetir(cliente):
    documento(ProyectoFactory(cliente=cliente))
    documento(ProyectoFactory(cliente=cliente))
    assert DocumentoCobro.objects.filter(cufe="").count() == 2


# --- Carga masiva (T-55) -----------------------------------------------------------------------------------------


def _xml(nit_zeo, n: int, **kwargs) -> str:
    return adjunto_xml(factura_xml(nit_emisor=nit_zeo, numero=f"ZEO{n}", cufe=cufe_n(n), **kwargs))


@pytest.fixture
def lote(nit_zeo, cliente):
    """Tres facturas del mismo cliente (dos de 1.000.000 y una de 500.000), un PDF, basura de macOS, un XML dañado y
    un .zip de factura adentro con otro cliente."""
    otro_cliente = ClienteFactory(numero_documento=NIT_CLIENTE_2)
    unico = ProyectoFactory(cliente=cliente, valor_neto=1000000)
    medio = ProyectoFactory(cliente=cliente, valor_neto=500000)
    del_otro = ProyectoFactory(cliente=otro_cliente, valor_neto=2000000)
    interno = zip_con(
        {
            "ad501.xml": _xml(nit_zeo, 501, nit_cliente=NIT_CLIENTE_2, subtotal="2000000.00", iva="380000.00"),
            "fv501.pdf": b"%PDF",
        }
    )
    contenido = zip_con(
        {
            "facturas/ad401.xml": _xml(nit_zeo, 401),
            "facturas/ad402.xml": _xml(nit_zeo, 402),
            "facturas/ad403.xml": _xml(nit_zeo, 403, subtotal="500000.00", iva="95000.00"),
            "facturas/ad401.pdf": b"%PDF",
            "__MACOSX/facturas/._ad401.xml": b"basura",
            "facturas/danado.xml": "<a><b>",
            "facturas/fv501.zip": interno,
        }
    )
    return {"contenido": contenido, "unico": unico, "medio": medio, "del_otro": del_otro}


def test_lote_lee_y_clasifica_cada_factura(lote):
    r = services.revisar_lote_dian([("facturas.zip", lote["contenido"])], hoy=HOY)
    por_archivo = {f["archivo"]: f for f in r["filas"]}
    assert set(por_archivo) == {
        "facturas/ad401.xml",
        "facturas/ad402.xml",
        "facturas/ad403.xml",
        "facturas/danado.xml",
        "facturas/fv501.zip/ad501.xml",
    }
    # La primera de 1.000.000 toma el único trabajo que coincide; a la segunda ya no se le sugiere el mismo saldo.
    assert por_archivo["facturas/ad401.xml"]["estado"] == services.EstadoLote.LISTA
    assert por_archivo["facturas/ad401.xml"]["proyecto_sugerido"] == lote["unico"].pk
    assert por_archivo["facturas/ad402.xml"]["estado"] == services.EstadoLote.ELEGIR
    assert por_archivo["facturas/ad402.xml"]["proyecto_sugerido"] is None
    assert por_archivo["facturas/ad403.xml"]["proyecto_sugerido"] == lote["medio"].pk
    assert por_archivo["facturas/fv501.zip/ad501.xml"]["proyecto_sugerido"] == lote["del_otro"].pk
    assert por_archivo["facturas/danado.xml"]["estado"] == services.EstadoLote.ERROR
    assert "dañado" in por_archivo["facturas/danado.xml"]["error"]
    assert set(r["ignorados"]) == {"facturas/ad401.pdf", "facturas/fv501.zip/fv501.pdf"}
    assert r["resumen"]["LISTA"] == 3 and r["resumen"]["ERROR"] == 1 and r["resumen"]["ELEGIR"] == 1


def test_lote_con_factura_repetida_y_ya_registrada(nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente, valor_neto=5000000)
    documento(proyecto, numero="402")
    contenido = zip_con({"a.xml": _xml(nit_zeo, 401), "copia/a.xml": _xml(nit_zeo, 401), "b.xml": _xml(nit_zeo, 402)})
    filas = services.revisar_lote_dian([("lote.zip", contenido)], hoy=HOY)["filas"]
    estados = {f["archivo"]: f["estado"] for f in filas}
    assert estados == {"a.xml": "ELEGIR", "copia/a.xml": "BLOQUEADA", "b.xml": "YA_REGISTRADA"}
    assert "repetida en lo que cargaste" in next(f for f in filas if f["archivo"] == "copia/a.xml")["bloqueos"][0]


def test_lote_un_xml_suelto_tambien_sirve(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente, valor_neto=1000000)
    r = services.revisar_lote_dian([("ad401.xml", _xml(nit_zeo, 401).encode())], hoy=HOY)
    assert [f["estado"] for f in r["filas"]] == ["LISTA"]


def test_varios_archivos_a_la_vez(nit_zeo, cliente):
    """Varios archivos sin comprimirlos: .xml sueltos y .zip de la DIAN; uno que no sirve no tumba el resto."""
    ProyectoFactory(cliente=cliente, valor_neto=5000000)
    archivos = [
        ("ad401.xml", _xml(nit_zeo, 401).encode()),
        ("fv402.zip", zip_con({"ad402.xml": _xml(nit_zeo, 402), "fv402.pdf": b"%PDF"})),
        ("foto.png", b"\x89PNG no es factura"),
    ]
    r = services.revisar_lote_dian(archivos, hoy=HOY)
    estados = {f["archivo"]: f["estado"] for f in r["filas"]}
    assert estados == {"ad401.xml": "ELEGIR", "fv402.zip/ad402.xml": "ELEGIR", "foto.png": "ERROR"}
    assert r["ignorados"] == ["fv402.zip/fv402.pdf"]


def test_varios_archivos_un_solo_archivo_malo_falla_con_su_mensaje():
    with pytest.raises(dian.ErrorArchivoDian, match="no es un .zip"):
        dian.leer_varios([("foto.png", b"no")])
    with pytest.raises(dian.ErrorArchivoDian, match="al menos un archivo"):
        dian.leer_varios([])


def test_varios_archivos_misma_factura_en_dos_archivos_se_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente, valor_neto=5000000)
    xml = _xml(nit_zeo, 401).encode()
    filas = services.revisar_lote_dian([("a.xml", xml), ("fv.zip", zip_con({"a.xml": xml}))], hoy=HOY)["filas"]
    assert [f["estado"] for f in filas] == ["ELEGIR", "BLOQUEADA"]


def test_lote_sin_xml_y_demasiadas_facturas(nit_zeo, monkeypatch):
    with pytest.raises(dian.ErrorArchivoDian, match="ningún archivo XML"):
        dian.leer_lote(zip_con({"a.pdf": b"%PDF"}))
    monkeypatch.setattr(dian, "MAX_LOTE_ARCHIVOS", 2)
    with pytest.raises(dian.ErrorArchivoDian, match="demasiados|más de 2"):
        dian.leer_lote(zip_con({f"{i}.xml": _xml(nit_zeo, i) for i in range(3)}))


def test_registrar_lote_registra_lo_elegido_y_sigue_si_una_falla(lote, admin_user):
    r = services.revisar_lote_dian([("facturas.zip", lote["contenido"])], hoy=HOY)
    fila = {f["archivo"]: f for f in r["filas"]}
    elecciones = {
        fila["facturas/ad401.xml"]["clave"]: lote["unico"].pk,
        fila["facturas/ad403.xml"]["clave"]: lote["medio"].pk,
        # Trabajo de otro cliente: no se deja.
        fila["facturas/ad402.xml"]["clave"]: lote["del_otro"].pk,
    }
    resultados = services.registrar_lote_dian([("facturas.zip", lote["contenido"])], elecciones, admin_user)
    estados = {x["archivo"]: (x["estado"], x["numero"]) for x in resultados}
    assert estados["facturas/ad401.xml"] == ("REGISTRADA", "ZEO401")
    assert estados["facturas/ad403.xml"] == ("REGISTRADA", "ZEO403")
    assert estados["facturas/ad402.xml"][0] == "ERROR"
    doc = DocumentoCobro.objects.get(numero="ZEO401")
    assert (doc.proyecto_id, doc.cufe, doc.dias_pago, doc.total) == (
        lote["unico"].pk,
        cufe_n(401),
        60,
        Decimal("1190000.00"),
    )
    assert doc.notas == "Sesión de fotos de prueba · OC 123"
    # Si se vuelve a registrar, no se duplica.
    otra_vez = services.registrar_lote_dian([("facturas.zip", lote["contenido"])], elecciones, admin_user)
    assert all(x["estado"] == "ERROR" for x in otra_vez)
    assert DocumentoCobro.objects.count() == 2


# --- Cliente y trabajo desde la factura (D-41) -------------------------------------------------------------------

NIT_NUEVO = "860555666"  # inventado: no está en la plataforma


def _xml_nuevo(nit_zeo, n: int, **kwargs) -> bytes:
    return _xml(nit_zeo, n, nit_cliente=NIT_NUEVO, **kwargs).encode()


def test_cliente_que_no_esta_queda_listo_y_se_crea_al_registrar(nit_zeo, admin_user):
    from apps.terceros.models import Cliente

    r = services.revisar_lote_dian([("ad401.xml", _xml_nuevo(nit_zeo, 401))], hoy=HOY)
    fila = r["filas"][0]
    assert (fila["estado"], fila["proyecto_sugerido"], fila["bloqueos"]) == ("LISTA", "nuevo", [])
    assert fila["plataforma"]["crear"]["cliente"]["numero_documento"] == NIT_NUEVO
    assert Cliente.objects.count() == 0  # revisar no guarda

    resultados = services.registrar_lote_dian(
        [("ad401.xml", _xml_nuevo(nit_zeo, 401))], {fila["clave"]: "nuevo"}, admin_user
    )
    assert resultados[0]["estado"] == "REGISTRADA", resultados
    assert "se creó el cliente CLIENTE INVENTADO SAS y el trabajo" in resultados[0]["mensaje"]
    nuevo = Cliente.objects.get(numero_documento=NIT_NUEVO)
    assert (nuevo.nombre, nuevo.tipo_documento, nuevo.digito_verificacion, nuevo.email, nuevo.telefono) == (
        "CLIENTE INVENTADO SAS",
        "NIT",
        calcular_dv_nit(NIT_NUEVO),
        "facturas@inventado.test",
        "6010000000",
    )
    doc = DocumentoCobro.objects.get(numero="ZEO401")
    assert (doc.proyecto.cliente, doc.proyecto.valor_neto, doc.proyecto.fecha_inicio, doc.proyecto.descripcion) == (
        nuevo,
        Decimal("1000000.00"),
        datetime.date(2026, 9, 1),
        "Fotografía publicitaria",
    )


def test_dos_facturas_del_mismo_cliente_nuevo_crean_un_solo_cliente(nit_zeo, admin_user):
    from apps.terceros.models import Cliente

    archivos = [("a.xml", _xml_nuevo(nit_zeo, 401)), ("b.xml", _xml_nuevo(nit_zeo, 402))]
    filas = services.revisar_lote_dian(archivos, hoy=HOY)["filas"]
    resultados = services.registrar_lote_dian(archivos, {f["clave"]: "nuevo" for f in filas}, admin_user)
    assert [x["estado"] for x in resultados] == ["REGISTRADA", "REGISTRADA"]
    assert Cliente.objects.filter(numero_documento=NIT_NUEVO).count() == 1
    assert DocumentoCobro.objects.values("proyecto").distinct().count() == 2


def test_cliente_existente_sin_trabajos_crea_solo_el_trabajo(nit_zeo, cliente, admin_user):
    archivos = [("a.xml", _xml(nit_zeo, 401).encode())]
    fila = services.revisar_lote_dian(archivos, hoy=HOY)["filas"][0]
    assert fila["plataforma"]["crear"] == {"cliente": None, "trabajo": True}
    resultados = services.registrar_lote_dian(archivos, {fila["clave"]: "nuevo"}, admin_user)
    assert resultados[0]["estado"] == "REGISTRADA"
    assert DocumentoCobro.objects.get().proyecto.cliente == cliente


def test_trabajo_nuevo_aunque_haya_otros(nit_zeo, cliente, admin_user):
    otro = ProyectoFactory(cliente=cliente, valor_neto=7000000)
    archivos = [("a.xml", _xml(nit_zeo, 401).encode())]
    fila = services.revisar_lote_dian(archivos, hoy=HOY)["filas"][0]
    assert fila["estado"] == "ELEGIR"
    services.registrar_lote_dian(archivos, {fila["clave"]: "nuevo"}, admin_user)
    assert DocumentoCobro.objects.get().proyecto != otro


def test_cliente_con_el_mismo_nombre_y_otro_nit_bloquea(nit_zeo):
    ClienteFactory(nombre="Cliente Inventado SAS", numero_documento="")
    fila = services.revisar_lote_dian([("a.xml", _xml_nuevo(nit_zeo, 401))], hoy=HOY)["filas"][0]
    assert fila["estado"] == "BLOQUEADA"
    assert "Ya hay un cliente llamado" in fila["bloqueos"][0]


def test_sin_permiso_para_crear_el_trabajo_no_queda_nada_a_medias(nit_zeo, django_user_model):
    from django.contrib.auth.models import Permission

    from apps.terceros.models import Cliente

    usuario = django_user_model.objects.create_user("sin_trabajos", password="x")
    usuario.user_permissions.add(
        *Permission.objects.filter(codename__in=["add_documentocobro", "add_cliente"]),
    )
    usuario = django_user_model.objects.get(pk=usuario.pk)  # refresca la caché de permisos
    archivos = [("a.xml", _xml_nuevo(nit_zeo, 401))]
    fila = services.revisar_lote_dian(archivos, hoy=HOY)["filas"][0]
    resultados = services.registrar_lote_dian(archivos, {fila["clave"]: "nuevo"}, usuario)
    assert resultados[0]["estado"] == "ERROR"
    assert "permiso para crear trabajos" in resultados[0]["mensaje"]
    # El cliente que alcanzó a crearse se deshizo.
    assert not Cliente.objects.filter(numero_documento=NIT_NUEVO).exists()


def test_leer_una_sola_factura_sigue_bloqueando_si_falta_el_cliente(nit_zeo):
    revision = services.revisar_lectura(dian.leer_xml(_xml_nuevo(nit_zeo, 401)))
    assert any("no está en la plataforma" in b for b in revision["bloqueos"])
    assert revision["plataforma"]["crear"] is None


# --- API ---------------------------------------------------------------------------------------------------------


def _subir(cliente_api, url, contenido: bytes, nombre="factura.zip", **extra):
    archivo = io.BytesIO(contenido)
    archivo.name = nombre
    return cliente_api.post(url, {"archivo": archivo, **extra}, format="multipart")


def test_api_leer_y_registrar(api_operacion, nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente)
    r = _subir(api_operacion, LEER, zip_dian(nit_zeo))
    assert r.status_code == 200, r.content
    datos = r.json()
    assert datos["bloqueos"] == []
    assert datos["factura"]["total"] == "1190000.00"
    assert datos["factura"]["fecha_emision"] == "2026-09-01"
    assert datos["plataforma"]["proyectos"][0]["id"] == proyecto.pk
    assert DocumentoCobro.objects.count() == 0  # leer no guarda

    f = datos["factura"]
    r = api_operacion.post(
        DOCS,
        {
            "proyecto": proyecto.pk,
            "numero": f["numero"],
            "fecha_emision": f["fecha_emision"],
            "subtotal": f["subtotal"],
            "dias_pago": f["dias_pago"],
            "cufe": f["cufe"],
            "iva_dian": f["iva"],
            "total_dian": f["total"],
        },
        format="json",
    )
    assert r.status_code == 201, r.content
    assert DocumentoCobro.objects.get().cufe == CUFE
    r = _subir(api_operacion, LEER, zip_dian(nit_zeo))
    assert any("ya está registrada" in b for b in r.json()["bloqueos"])


def test_api_leer_xml_suelto(api_operacion, nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    r = _subir(api_operacion, LEER, adjunto_xml(factura_xml(nit_emisor=nit_zeo)).encode(), "ad0900.xml")
    assert r.status_code == 200, r.content
    assert r.json()["factura"]["archivo_xml"] == "ad0900.xml"


def test_api_archivo_que_no_es_factura(api_operacion):
    r = _subir(api_operacion, LEER, b"hola", "factura.pdf")
    assert r.status_code == 400
    assert "no es un .zip" in r.json()["detail"]


def test_api_lote_leer_y_registrar(api_operacion, lote):
    r = _subir(api_operacion, LEER_LOTE, lote["contenido"], "facturas.zip")
    assert r.status_code == 200, r.content
    filas = {f["archivo"]: f for f in r.json()["filas"]}
    assert filas["facturas/ad401.xml"]["factura"]["subtotal"] == "1000000.00"
    elecciones = {filas["facturas/ad401.xml"]["clave"]: filas["facturas/ad401.xml"]["proyecto_sugerido"]}
    r = _subir(api_operacion, REGISTRAR_LOTE, lote["contenido"], "facturas.zip", elecciones=json.dumps(elecciones))
    assert r.status_code == 200, r.content
    assert [x["estado"] for x in r.json()["resultados"]] == ["REGISTRADA"]
    assert DocumentoCobro.objects.filter(numero="ZEO401").exists()


def test_api_lote_varios_archivos(api_operacion, nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente, valor_neto=5000000)

    def archivos():
        uno, dos = io.BytesIO(_xml(nit_zeo, 401).encode()), io.BytesIO(_xml(nit_zeo, 402).encode())
        uno.name, dos.name = "ad401.xml", "ad402.xml"
        return [uno, dos]

    r = api_operacion.post(LEER_LOTE, {"archivo": archivos()}, format="multipart")
    assert r.status_code == 200, r.content
    filas = r.json()["filas"]
    assert [f["archivo"] for f in filas] == ["ad401.xml", "ad402.xml"]
    elecciones = json.dumps({f["clave"]: proyecto.pk for f in filas})
    r = api_operacion.post(REGISTRAR_LOTE, {"archivo": archivos(), "elecciones": elecciones}, format="multipart")
    assert r.status_code == 200, r.content
    assert [x["estado"] for x in r.json()["resultados"]] == ["REGISTRADA", "REGISTRADA"]


def test_api_lote_elecciones_invalidas(api_operacion, lote):
    for malas in ("{}", '{"x": "uno"}', "[1]"):
        r = _subir(api_operacion, REGISTRAR_LOTE, lote["contenido"], elecciones=malas)
        assert r.status_code == 400, malas


def test_api_permisos(api_contabilidad, api, nit_zeo):
    for url in (LEER, LEER_LOTE):
        assert _subir(api_contabilidad, url, zip_dian(nit_zeo)).status_code == 403
        assert _subir(api, url, zip_dian(nit_zeo)).status_code in (401, 403)
    r = _subir(api_contabilidad, REGISTRAR_LOTE, zip_dian(nit_zeo), elecciones='{"a": 1}')
    assert r.status_code == 403
