# Factura electrónica de la DIAN: estructura del XML y reglas para cargarlo

Referencia para `apps/facturacion/dian.py` y `services.revisar_factura_dian` (E5-3, T-53). Fuente principal:
**Anexo técnico de factura electrónica de venta, versión 1.9** (Resolución DIAN 000165 de 2023, obligatorio desde el
1-may-2024 según la Resolución 000008 de 2024). Las tablas de códigos no están en el PDF del anexo: están en la «Caja
de herramientas» de la DIAN (archivo Excel). Lo marcado *(por confirmar)* viene de fuentes secundarias o del ejemplo
real y no se ha comprobado contra esas tablas.

Revisado con un ejemplo real de ZËO (dic-2026, generado con la **Solución Gratuita de la DIAN**). Sus datos (NIT,
nombres, valores, CUFE) **no** se copian aquí ni en las pruebas: las pruebas usan XML sintéticos.

## 1. Qué llega

- Un **.zip** con el PDF (representación gráfica) y un XML. A veces se tienen el .xml y el .pdf sueltos (así los
  descarga la Solución Gratuita).
- El XML es un **`AttachedDocument`** (contenedor, `CustomizationID` = «Documentos adjuntos»). Lleva, como texto
  dentro de `CDATA`:
  1. la factura (`Invoice`) en `cac:Attachment/cac:ExternalReference/cbc:Description`;
  2. la respuesta de la DIAN (`ApplicationResponse`) en
     `cac:ParentDocumentLineReference/cac:DocumentReference/cac:Attachment/cac:ExternalReference/cbc:Description`.
- También puede llegar la `Invoice` sola (sin validación de la DIAN adentro).
- Codificación: UTF-8 casi siempre; el lector acepta BOM, Latin-1 y UTF-16 (probado). Los nombres pueden venir con
  referencias de carácter (`Z&#203;O`), que son válidas (no son entidades declaradas).

## 2. Validación de la DIAN (`ApplicationResponse`)

| Dónde | Qué significa |
|---|---|
| `cac:DocumentResponse/cac:Response/cbc:ResponseCode` | **02** = documento validado; **04** = rechazado (anexo §6.5.3, tabla 8) |
| `cac:DocumentResponse/cac:LineResponse/...` | **Notificaciones** (p. ej. `RUT01`, `FAM07`): avisos que no impiden la validación. **No bloquean** |
| `cbc:UUID@schemeName` = `CUDE-SHA384` | Identificador de la respuesta (no es el CUFE) |

Eventos RADIAN (mismos elementos, otros códigos): 030 acuse de recibo, 031 reclamo, 032 recibo del bien o servicio,
033 aceptación expresa, 034 aceptación tácita. Los emite el comprador, salvo la tácita, que la registra el emisor
pasados 3 días hábiles del evento 032 sin reclamo (anexo §6.5.1, regla LGC14). Solo importan si la factura se
negocia como título valor (factoring).

## 3. La factura (`Invoice`): campos que usa la plataforma

| Dato | XPath (desde `Invoice`) | Nota |
|---|---|---|
| Ambiente | `cbc:ProfileExecutionID` | **1 = producción**, 2 = pruebas *(tabla 13.1.1, por confirmar)*. Una factura de pruebas no tiene efectos legales (anexo §13.2) |
| Número | `cbc:ID` | Prefijo pegado al número (`ZEO123`); el PDF lo muestra con guion. `normalizar_numero` lo iguala |
| CUFE | `cbc:UUID` (`schemeName` = `CUFE-SHA384`) | 96 caracteres hexadecimales |
| Tipo | `cbc:InvoiceTypeCode` | 01 venta nacional *(otros: 02 exportación, 03/04 contingencia; por confirmar)* |
| Operación | `cbc:CustomizationID` | 10 = estándar |
| Fechas | `cbc:IssueDate`, `cbc:IssueTime`, `cbc:DueDate` | Si no hay `DueDate`: `cac:PaymentMeans/cbc:PaymentDueDate` |
| Forma de pago | `cac:PaymentMeans/cbc:ID` | 1 contado, 2 crédito *(por confirmar)* |
| Medio de pago | `cac:PaymentMeans/cbc:PaymentMeansCode` | 10 efectivo, 42 consignación, 47 transferencia… *(por confirmar)* |
| Notas | `cbc:Note` (varias) | Texto libre; la Solución Gratuita pone aquí la orden de compra del cliente |
| Emisor | `cac:AccountingSupplierParty/cac:Party/cac:PartyTaxScheme/cbc:CompanyID` | NIT **sin** DV; el DV va en `@schemeID`; `@schemeName` 31 = NIT, 13 = cédula |
| Cliente | `cac:AccountingCustomerParty/...` (igual) | Además: dirección, ciudad (código DANE en `cac:Address/cbc:ID`), correo y teléfono en `cac:Contact` |
| Responsabilidades | `.../cac:PartyTaxScheme/cbc:TaxLevelCode` | Varias separadas por `;` (`O-13;O-15`); `R-99-PN` = no aplica/otros (anexo, regla FAK26) |
| Resolución | `ext:UBLExtensions/.../sts:DianExtensions/sts:InvoiceControl` | `InvoiceAuthorization` (número), `AuthorizationPeriod` (vigencia), `AuthorizedInvoices` (`Prefix`, `From`, `To`) |
| Consulta | `sts:DianExtensions/sts:QRCode` | URL de consulta en el catálogo de la DIAN con el CUFE |
| Proveedor | `sts:SoftwareProvider/sts:ProviderID` | El NIT de la DIAN (800197268) indica la Solución Gratuita |

### Totales (`cac:LegalMonetaryTotal`)

| Elemento | Qué es |
|---|---|
| `cbc:LineExtensionAmount` | Suma de las líneas antes de impuestos (subtotal) |
| `cbc:TaxExclusiveAmount` | Base gravable |
| `cbc:TaxInclusiveAmount` | Subtotal + impuestos (el **total** de la factura) |
| `cbc:AllowanceTotalAmount` / `cbc:ChargeTotalAmount` | Descuentos y cargos globales |
| `cbc:PrepaidAmount` | Anticipos |
| `cbc:PayableRoundingAmount` | Ajuste por redondeo |
| `cbc:PayableAmount` | Lo que debe pagar el cliente |

### Impuestos y retenciones

- Impuestos cobrados: `cac:TaxTotal` (uno por tributo) con `cac:TaxSubtotal/cac:TaxCategory/cac:TaxScheme/cbc:ID`.
  Códigos de tributo: 01 IVA, 03 ICA, 04 INC; retenciones: 05 ReteIVA, 06 ReteFuente (renta), 07 ReteICA
  *(tabla 13.2.2; 01/04/03 confirmados por la fórmula del CUFE)*.
- Retenciones: `cac:WithholdingTaxTotal` es **opcional (0..N)** e **informativo** (anexo, regla FAT01). La
  retención real la practica el cliente al pagar, así que la del XML es solo una pista.
- **Se repiten en cada línea** (`cac:InvoiceLine/cac:TaxTotal`, `.../cac:WithholdingTaxTotal`): se suman solo
  las del nivel de la factura para no contar dos veces.
- El `cbc:Percent` de ReteICA puede venir **en por mil** (un 10,00 que en realidad es el 1 %). No se calcula nada con
  ese porcentaje: se usa el valor (`cbc:TaxAmount`).
- La Solución Gratuita agrega una extensión propia (`CustomTagGeneral/TotalesCop`) con los totales repetidos. No es
  del estándar: no se usa.

## 4. Redondeo y tolerancias (anexo §5.2.1)

- Redondeo **al par** (`round-half-to-even`, NTC 3711), no «la mitad hacia arriba».
- Los valores monetarios admiten una **tolerancia de ±2,00**.
- El IVA (`cbc:TaxAmount` del tributo 01) se puede **aproximar a la decena de pesos** (Decreto 1625 de 2016, art.
  1.3.1.1.1), con tolerancia de **±5,00**.
- Hasta 6 decimales en los montos (`p (0-6)`).
- La plataforma acepta esas tolerancias y guarda el IVA de la factura (`valores_dian`, D-40). El ETL sigue
  exigiendo igualdad al centavo.

## 5. CUFE (anexo §11.2)

`CUFE = SHA-384(NumFac + FecFac + HorFac + ValFac + "01" + ValIva + "04" + ValInc + "03" + ValIca + ValTot + NitFE +
NumAdq + ClTec + TipoAmbiente)`, todo pegado sin separadores. Los valores van con punto y dos decimales
**truncados**; los NIT van sin DV; `ValTot` = `PayableAmount`; `TipoAmbiente` = `ProfileExecutionID`.

**ClTec** (la clave técnica del rango de numeración) **no viene en el XML**: se consulta con la resolución. Si la
plataforma la conoce, puede recalcular el CUFE y comprobar que el XML no fue alterado. Decisión pendiente: P-84.

## 6. Notas crédito y débito (para cuando se carguen)

- Raíz `CreditNote` / `DebitNote`, identificador CUDE.
- Referencian la factura en `cac:BillingReference/cac:InvoiceDocumentReference` (`cbc:ID`, `cbc:UUID` = CUFE,
  `cbc:IssueDate`).
- Tipo de operación: nota crédito 20 = con referencia a factura (por defecto), 22 = sin referencia (con período);
  nota débito 30 / 32 (anexo §13.2.5.3).
- Concepto: `cac:DiscrepancyResponse/cbc:ResponseCode` *(tabla 13.2.4/13.2.5; p. ej. 2 anulación de factura;
  por confirmar)*.
- Una factura **rechazada** por la DIAN no se anula con nota crédito: se corrige y se reenvía con el mismo número.

## 7. Qué revisa la plataforma al cargar (T-55, D-40)

| Regla | Qué hace |
|---|---|
| Validada por la DIAN (02) | Bloquea si no |
| Observaciones de la DIAN (RUT01, FAM…) | Aviso en un desplegable; no bloquean |
| Ambiente de pruebas (`ProfileExecutionID` ≠ 1) | Bloquea |
| Emisor = empresa de la plataforma (NIT) | Bloquea si no; el DV se revisa con módulo 11 y avisa |
| Cliente por NIT | Si no existe, se crea solo al registrar con los datos del XML, junto con su trabajo (D-41) |
| Número o CUFE repetido | Bloquea; en la carga masiva, también si se repite dentro del .zip |
| CUFE coherente dentro del contenedor | Bloquea si el de la `Invoice` no es el de la respuesta o el contenedor |
| Formato del CUFE (96 hexadecimales) | Aviso |
| IVA y total | Tolerancias de la DIAN: IVA ±5, total ±2; se guarda el IVA de la factura (D-40) |
| INC, ICA u otros impuestos | Bloquea con mensaje que nombra el impuesto |
| Varias tarifas de IVA | Bloquea con mensaje que nombra las tarifas |
| Tipo de factura ≠ 01, descuentos, cargos, anticipos | Aviso |
| Resolución vencida, por vencer (60 días) o con pocos números (50) | Aviso (guardarla en la plataforma: P-84) |
| Notas crédito/débito o la respuesta de la DIAN sola | Se rechazan con mensaje claro |
| .xml suelto (sin .zip) | Se acepta |

## 8. Carga masiva

`POST /api/v1/documentos-cobro/leer-dian-lote/` recibe uno o varios archivos (campo `archivo` repetido): .xml, el .zip
de la DIAN o un .zip con muchas (un solo nivel de anidación). Con varios archivos, uno que no sirve queda como fila
con error y los demás siguen. Límites: 50 MB en total, 500 facturas, 300 MB descomprimido por .zip. Los
PDF y los archivos de sistema (`__MACOSX/`, `._*`) se ignoran y se listan. Cada factura se lee por separado y queda en
un estado: `LISTA` (un trabajo coincide justo y se sugiere), `ELEGIR`, `YA_REGISTRADA`, `BLOQUEADA` o `ERROR` (no se
pudo leer). La clave de cada factura es su CUFE (o `archivo#número` si no trae).

`POST /api/v1/documentos-cobro/registrar-dian-lote/` recibe los mismos archivos y `elecciones` (`{clave: id_proyecto}`).
El servidor vuelve a leer y revisar todo; cada factura se registra en su propio punto de guardado y devuelve
`REGISTRADA` o `ERROR` con su mensaje. Ninguno de los dos guarda el PDF ni el XML (P-88).
