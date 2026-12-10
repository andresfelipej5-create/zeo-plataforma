"""E5-3: cargar el .zip de la factura electrónica de la DIAN.

XML SINTÉTICOS: NIT y nombres inventados (CLAUDE.md §6).
"""

import datetime
import io
import zipfile
from decimal import Decimal

import pytest

from apps.core.models import Empresa
from apps.facturacion import dian, services
from apps.facturacion.models import DocumentoCobro
from apps.proyectos.tests.factories import ProyectoFactory
from apps.terceros.tests.factories import ClienteFactory

from .factories import documento

pytestmark = pytest.mark.django_db

DOCS = "/api/v1/documentos-cobro/"
LEER = f"{DOCS}leer-dian/"
NS = (
    'xmlns="urn:oasis:names:specification:ubl:schema:xsd:{raiz}-2" '
    'xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" '
    'xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"'
)
NIT_CLIENTE = "800111222"  # inventado
CUFE = "a1b2c3d4" * 12


def factura_xml(
    *,
    nit_emisor,
    numero="ZEO300",
    cufe=CUFE,
    subtotal="1000000.00",
    iva="190000.00",
    total=None,
    nit_cliente=NIT_CLIENTE,
    raiz="Invoice",
    moneda="COP",
):
    total = total or str(Decimal(subtotal) + Decimal(iva))
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<{raiz} {NS.format(raiz=raiz)}>
  <cbc:ID>{numero}</cbc:ID>
  <cbc:UUID schemeName="CUFE-SHA384">{cufe}</cbc:UUID>
  <cbc:IssueDate>2026-09-01</cbc:IssueDate>
  <cbc:IssueTime>10:15:00-05:00</cbc:IssueTime>
  <cbc:DueDate>2026-10-31</cbc:DueDate>
  <cbc:InvoiceTypeCode>01</cbc:InvoiceTypeCode>
  <cbc:Note>Sesión de fotos de prueba</cbc:Note>
  <cbc:DocumentCurrencyCode>{moneda}</cbc:DocumentCurrencyCode>
  <cac:AccountingSupplierParty><cac:Party><cac:PartyTaxScheme>
    <cbc:RegistrationName>EMISOR DE PRUEBA</cbc:RegistrationName>
    <cbc:CompanyID schemeID="1">{nit_emisor}</cbc:CompanyID>
  </cac:PartyTaxScheme></cac:Party></cac:AccountingSupplierParty>
  <cac:AccountingCustomerParty><cac:Party><cac:PartyTaxScheme>
    <cbc:RegistrationName>CLIENTE INVENTADO SAS</cbc:RegistrationName>
    <cbc:CompanyID schemeID="7">{nit_cliente}</cbc:CompanyID>
  </cac:PartyTaxScheme></cac:Party></cac:AccountingCustomerParty>
  <cac:TaxTotal>
    <cbc:TaxAmount currencyID="COP">{iva}</cbc:TaxAmount>
    <cac:TaxSubtotal>
      <cbc:TaxableAmount currencyID="COP">{subtotal}</cbc:TaxableAmount>
      <cbc:TaxAmount currencyID="COP">{iva}</cbc:TaxAmount>
      <cac:TaxCategory><cbc:Percent>19.00</cbc:Percent>
        <cac:TaxScheme><cbc:ID>01</cbc:ID><cbc:Name>IVA</cbc:Name></cac:TaxScheme></cac:TaxCategory>
    </cac:TaxSubtotal>
  </cac:TaxTotal>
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
    <cac:Item><cbc:Description>Fotografía publicitaria</cbc:Description></cac:Item>
    <cac:Price><cbc:PriceAmount currencyID="COP">{subtotal}</cbc:PriceAmount></cac:Price>
  </cac:InvoiceLine>
</{raiz}>"""


def respuesta_xml(codigo="02"):
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<ApplicationResponse {NS.format(raiz="ApplicationResponse")}>
  <cac:DocumentResponse><cac:Response>
    <cbc:ResponseCode>{codigo}</cbc:ResponseCode>
    <cbc:Description>Documento validado por la DIAN</cbc:Description>
  </cac:Response></cac:DocumentResponse>
</ApplicationResponse>"""


def adjunto_xml(factura: str, validacion: str = "02") -> str:
    def cdata(texto):
        return f"<![CDATA[{texto}]]>"

    return f"""<?xml version="1.0" encoding="UTF-8"?>
<AttachedDocument {NS.format(raiz="AttachedDocument")}>
  <cbc:ID>ADJ-1</cbc:ID>
  <cac:Attachment><cac:ExternalReference>
    <cbc:MimeCode>text/xml</cbc:MimeCode>
    <cbc:Description>{cdata(factura)}</cbc:Description>
  </cac:ExternalReference></cac:Attachment>
  <cac:ParentDocumentLineReference><cac:DocumentReference><cac:Attachment><cac:ExternalReference>
    <cbc:Description>{cdata(respuesta_xml(validacion))}</cbc:Description>
  </cac:ExternalReference></cac:Attachment></cac:DocumentReference></cac:ParentDocumentLineReference>
</AttachedDocument>"""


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


# --- Lectura del archivo -----------------------------------------------------------------------------------------


def test_lee_attached_document_con_validacion(nit_zeo):
    f = dian.leer_zip(zip_dian(nit_zeo))
    assert (f["numero"], f["cufe"]) == ("ZEO300", CUFE)
    assert f["fecha_emision"] == datetime.date(2026, 9, 1)
    assert (f["fecha_vencimiento"], f["dias_pago"]) == (datetime.date(2026, 10, 31), 60)
    assert (f["subtotal"], f["iva"], f["total"]) == (
        Decimal("1000000.00"),
        Decimal("190000.00"),
        Decimal("1190000.00"),
    )
    assert f["porcentaje_iva"] == Decimal("19.00")
    assert f["retenciones"] == [{"codigo": "06", "nombre": "ReteFuente", "valor": Decimal("40000.00")}]
    assert f["cliente"] == {"nit": NIT_CLIENTE, "dv": "7", "nombre": "CLIENTE INVENTADO SAS"}
    assert f["lineas"][0]["descripcion"] == "Fotografía publicitaria"
    assert f["notas"] == ["Sesión de fotos de prueba"]
    assert f["validacion"]["validada"] is True
    assert (f["archivo_xml"], f["archivo_pdf"]) == ("ad0900.xml", "fv0900.pdf")


def test_lee_invoice_directa_sin_validacion():
    f = dian.leer_zip(zip_con({"carpeta/fv.xml": factura_xml(nit_emisor="900123456")}))
    assert f["numero"] == "ZEO300"
    assert f["validacion"]["validada"] is None
    assert f["archivo_pdf"] == ""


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
    ],
)
def test_archivos_que_no_se_aceptan(contenido, mensaje):
    with pytest.raises(dian.ErrorArchivoDian, match=mensaje):
        dian.leer_zip(contenido)


def test_entidades_dentro_de_la_factura_embebida_tambien_se_rechazan():
    malo = '<!DOCTYPE Invoice [<!ENTITY e SYSTEM "file:///etc/passwd">]><Invoice/>'
    with pytest.raises(dian.ErrorArchivoDian, match="DOCTYPE"):
        dian.leer_zip(zip_con({"ad.xml": adjunto_xml(malo)}))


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
    r = services.revisar_factura_dian(zip_dian(nit_zeo))
    assert r["bloqueos"] == []
    p = r["plataforma"]
    assert (p["empresa"], p["numero"], p["cliente"]["id"]) == ("ZEO", "ZEO300", cliente.pk)
    assert p["iva_calculado"] == Decimal("190000.00")
    assert [x["id"] for x in p["proyectos"]] == [justo.pk, otro.pk]
    assert p["proyectos"][0]["coincide"] is True


def test_lo_ya_facturado_se_descuenta_de_la_sugerencia(nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente, valor_neto=2000000)
    documento(proyecto, subtotal="1000000")
    fila = services.revisar_factura_dian(zip_dian(nit_zeo))["plataforma"]["proyectos"][0]
    assert (fila["facturado"], fila["por_facturar"], fila["coincide"]) == (
        Decimal("1000000.00"),
        Decimal("1000000.00"),
        True,
    )


def test_iva_distinto_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    r = services.revisar_factura_dian(zip_dian(nit_zeo, iva="180000.00"))
    assert any("IVA" in b for b in r["bloqueos"])


def test_cliente_desconocido_y_emisor_ajeno_bloquean(nit_zeo):
    r = services.revisar_factura_dian(zip_dian("111222333"))
    assert any("no una empresa de la plataforma" in b for b in r["bloqueos"])
    assert any("Créelo primero" in b for b in r["bloqueos"])


def test_no_validada_por_la_dian_bloquea(nit_zeo, cliente):
    ProyectoFactory(cliente=cliente)
    contenido = zip_con({"ad.xml": adjunto_xml(factura_xml(nit_emisor=nit_zeo), validacion="04")})
    r = services.revisar_factura_dian(contenido)
    assert any("no validó" in b for b in r["bloqueos"])


def test_factura_ya_registrada_por_numero_o_cufe(nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente)
    documento(proyecto, numero="300")
    r = services.revisar_factura_dian(zip_dian(nit_zeo))
    assert r["plataforma"]["ya_registrada"]["numero"] == "ZEO300"
    assert any("ya está registrada" in b for b in r["bloqueos"])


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


# --- API ---------------------------------------------------------------------------------------------------------


def _subir(cliente_api, contenido: bytes, nombre="factura.zip"):
    archivo = io.BytesIO(contenido)
    archivo.name = nombre
    return cliente_api.post(LEER, {"archivo": archivo}, format="multipart")


def test_api_leer_y_registrar(api_operacion, nit_zeo, cliente):
    proyecto = ProyectoFactory(cliente=cliente)
    r = _subir(api_operacion, zip_dian(nit_zeo))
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
    r = _subir(api_operacion, zip_dian(nit_zeo))
    assert any("ya está registrada" in b for b in r.json()["bloqueos"])


def test_api_archivo_que_no_es_zip(api_operacion):
    r = _subir(api_operacion, b"hola", "factura.pdf")
    assert r.status_code == 400
    assert "no es un .zip" in r.json()["detail"]


def test_api_permisos(api_contabilidad, api, nit_zeo):
    assert _subir(api_contabilidad, zip_dian(nit_zeo)).status_code == 403
    assert _subir(api, zip_dian(nit_zeo)).status_code in (401, 403)
