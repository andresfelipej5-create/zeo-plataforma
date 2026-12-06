# Procesos del negocio: actuales y futuros

> Los procesos **actuales** salen de la reunión del 3-dic-2026 y de los Excel. Los **futuros** son la propuesta
> de la plataforma; las reglas sin confirmar remiten a `DECISIONS.md` (códigos P-xx).

## Flujo principal (futuro)

```mermaid
flowchart LR
  C[Cliente] --> Q[Cotización]
  Q -->|aprobada| P[Proyecto]
  P --> S[Programación / calendario]
  P --> K[Costos con proveedores]
  P --> F[Facturación]
  F --> R[Recaudo]
  R --> CA[Cartera actualizada]
  K --> PP[Pagos a proveedores]
  F & K --> RE[Rentabilidad]
```

---

## P1. Cotizar

**Hoy.** Johan copia un Excel de cotización (hoja OP1). Encabezado: fecha, cliente, contacto, JOB, territorio,
tiempo, medios, concepto, referencia (REFF), empresa. Ítems: concepto/descripción, QTY, DÍAS, DÍA VIAJE 50 %,
UNIT COP, COP. Sección "OTROS" (transporte). Pie: SUB TOTAL, RTE FTE 4 %, RTE ICA 0,966 %, TOTAL, IVA 19 %,
TOTAL+IVA, y condiciones (jornada 12 h, hora extra 10 %, día de viaje 50 %, pago a 30 días, validez 30 días).
Una hoja INVENTARIO lista cada ítem con **quién lo pone** (ZEO o un proveedor: "SIMON B", "EDGAR", "MAU").
Las tarifas ya vienen negociadas; a veces el cliente pide ítems desglosados y a veces totales.
Cuando el cliente pide "que le llegue el neto", se **suman las retenciones** al subtotal antes del IVA.

**Futuro.**
1. Crear cotización: empresa (ZËO/JB), cliente (buscar o crear), contacto, referencia, datos del trabajo.
2. Agregar ítems con categoría (asistencia, equipo, transporte…), cantidad, días, días de viaje, tarifa.
   Para cada ítem, opcional: fuente (propio/proveedor), proveedor y costo estimado → permite ver el margen esperado.
3. El sistema calcula subtotal, retenciones (si se marca "sumar retenciones"), IVA (solo si la empresa es
   responsable de IVA) y total. **Fórmula exacta de "sumar retenciones": pendiente P-08.**
4. Estados: Borrador → Enviada → Aprobada / Rechazada (o Anulada).
5. Exportar PDF con logo (etapa posterior; logo pendiente P-16).

## P2. Aprobar y crear el proyecto

**Hoy.** Al aprobarse, Johan agenda en Google Calendar y luego la mamá crea la fila en 2026 GENERAL
mirando calendario + cotización. Si cambian cosas (más asistentes, más equipo), Johan modifica la cotización
y luego el Excel.

**Futuro.** Al marcar la cotización como Aprobada, el sistema crea el **proyecto** con cliente, referencia,
empresa, valor neto (= subtotal de la cotización, o total antes de IVA si se sumaron retenciones: ver P-08)
y **desglose por categoría** calculado desde los ítems. Cambios después de aprobada: pendiente P-13.

## P3. Programar

**Hoy.** Google Calendar: evento por día con lo que se hará (asistencia, equipo, transporte).

**Futuro.** Cada proyecto tiene uno o varios días programados; un calendario mensual muestra todos.
Sincronizar o reemplazar Google Calendar: pendiente P-14.

## P4. Registrar costos y pagar proveedores

**Hoy.** Hoja PROV: por trabajo y mes, proveedor, conceptos, valor total, No CC/FAC, fecha de pago, desglose
por categoría. Johan consolida por proveedor a mano (p. ej. "todo lo de Julián Zamora de mayo y junio"), paga y
pinta en azul. Condiciones con proveedores varían: a algunos paga cada mes, a otros cuando el cliente paga
(52:33). Quiere estandarizar a pago mensual en 2027.

**Futuro.**
1. En el proyecto se registran sus **costos**: proveedor, categoría, valor, documento del proveedor.
   Sugeridos desde los ítems de la cotización que tienen proveedor.
2. **Cuentas por pagar**: lista de costos con saldo, por proveedor, con vencimiento = fecha + días de crédito
   del proveedor (campo manual, acordado en la reunión).
3. **Pago a proveedor**: un pago puede cubrir varios costos (consolidado). Al guardarlo, los saldos se actualizan solos.
4. Equipo propio (fuente = propio) no genera costo; Johan: "ya está pago… entra como ganancia" (14:04).

## P5. Facturar

**Hoy.** Factura electrónica en el facturador gratuito de la DIAN (ZËO) o cuenta de cobro (JB). En el Excel:
No FAC, V FAC (neto × 1,19 en ZËO), IVA, FECHA RAD (fecha de emisión/envío). A veces un trabajo de enero se factura
en abril porque el cliente lo pide. Un trabajo puede tener varias facturas (ej. "ZEO89,90,91,92").

**Futuro.** Desde el proyecto se registra el **documento de cobro**: tipo (factura/cuenta de cobro, según empresa),
número, fecha de emisión, subtotal, IVA (19 % si ZËO; 0 si JB), total y retenciones esperadas.
El vencimiento se calcula con el plazo del cliente (P-10). El CUFE es opcional (futuro cruce con DIAN).

## P6. Recaudar y cobrar (cartera)

**Hoy.** La mamá revisa la hoja CARTERA (por cliente); lo que está en blanco no está pagado. Para cobrar, copia el
bloque del cliente y se lo envía como consolidado. Al recibir un pago: lo anota en INGRESOS MES, lo actualiza en
2026 GENERAL, lo pinta de azul en CARTERA. Recibido = facturado − RTE FTE − RTE ICA (ej. factura $1.200 → recibe $1.197).
Cuentas: BC (Bancolombia) y RAPPI.

**Futuro.**
1. **Registrar pago recibido**: cliente, fecha, valor que entró, cuenta. Se aplica a uno o varios documentos
   pendientes de ese cliente; el sistema sugiere las retenciones (RTE FTE, RTE ICA) para que cuadre.
2. La **cartera se calcula sola**: saldo = total − (aplicado + retenciones). Los documentos con saldo 0 salen de la
   vista de cartera pero quedan en el historial (cumple lo pedido por Johan y lo propuesto por Andrés, 23:04).
3. Vista por cliente y por edad (por vencer, vencida 1–30, 31–60, 61–90, > 90 días) con alertas.
4. Consolidado por cliente exportable para enviarle (formato pendiente).

## P7. Controlar el IVA

**Hoy.** CONTROL IVA: IVA de cada factura emitida en el mes, aunque no la hayan pagado. Johan pide un consolidado:
"IVA facturado a la fecha, IVA recibido, IVA por recibir" para saber cuánto debe estar guardado (32:46).
La contadora calcula el IVA real a pagar (ventas − compras). La plataforma **no** reemplaza ese cálculo.

**Futuro.** Reporte por periodo (mes de emisión): IVA facturado, IVA de lo ya recaudado, IVA por recibir.
Cómo se calcula el "IVA recibido" en pagos parciales: pendiente P-17.

## P8. Medir rentabilidad

**Hoy.** No existe un reporte; Johan lo sabe porque negocia tarifas.

**Futuro.** Por proyecto: ingreso (valor neto) − costos de proveedores = margen y % de margen.
Agregado por cliente, mes y empresa. No incluye gastos fijos (eso sería utilidad de la empresa; etapa posterior).

## P9. Gastos fijos y otros egresos (etapa posterior)

**Hoy.** EGRESOS MES (todo pago que sale: servicios, proveedores, préstamos, créditos, tarjeta) y GASTOS FIJOS MES
(arriendo oficina, servicios públicos de dos sedes, internet, telefonía…).
**Futuro.** Registro de egresos con categoría; los gastos fijos son una categoría. No está en la primera versión.

## Reglas de negocio confirmadas

| # | Regla | Fuente |
|---|---|---|
| RN-01 | Un registro único para ZËO y JB, diferenciado por empresa (filtro) | Reunión 55:08 |
| RN-02 | IVA 19 % sobre el valor neto en ZËO | Reunión 6:36, Excel V FAC |
| RN-03 | JB (persona natural) no cobra IVA | Excel JB (sin IVA) — confirmar en P-24 |
| RN-04 | Retención en la fuente 4 % por servicios; ReteICA 0,966 % | Cotización, reunión 5:44 |
| RN-05 | Valor recibido = lo que entra al banco, ya con retenciones descontadas | Reunión 7:00 |
| RN-06 | La fecha que manda para impuestos y vencimientos es la de emisión de la factura | Reunión 25:59 |
| RN-07 | Días de crédito de proveedores: campo manual por ahora | Reunión 53:04 |
| RN-08 | El equipo propio no genera costo en el proyecto | Reunión 14:04 |
| RN-09 | Un trabajo pagado sale de la cartera, pero el historial se conserva | Reunión 23:04–23:17 |
| RN-10 | Los conceptos son casi siempre los mismos, pero pueden aparecer nuevos (impresión, obra, espacio) | Reunión 3:44, 8:28 |
