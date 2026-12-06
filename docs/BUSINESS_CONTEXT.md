# Contexto del negocio

> Fuentes: reunión Johan–Andrés del 3-dic-2026 (transcripción), `CONTROL GENERAL ZËO (persona juridica) 2026.xlsx`,
> `CONTROL GENERAL JB (persona natural) 2026.xlsx`, `Ejemplo Cotizacion.xlsx`, `Proveedores.xlsx`
> y el análisis del importador v1 (`tools/importador_v1/`).
> Lo que no sale de esas fuentes está marcado como **[supuesto]** o remitido a `DECISIONS.md`.

## 1. La empresa

- **ZËO SAS** (marca "ZËOWorks" en la cotización; NIT 901.900.431-1) es una empresa de **fotografía publicitaria**
  en Bogotá, Colombia, de **Johan**. Presta asistencia de fotografía, alquiler de equipos (luces, modificadores,
  cámaras, lentes, grip), transporte, postproducción/retoque, fotos y video para clientes como agencias, productoras
  y marcas.
- Johan también factura algunos trabajos **a su nombre como persona natural ("JB")**. Lo lleva en un Excel aparte
  con la misma estructura. JB emite **cuentas de cobro (CC)** sin IVA; ZËO emite **facturas electrónicas (ZEO###)**
  con IVA 19 % por el facturador gratuito de la DIAN.
- La **mamá de Johan** lleva el día a día de los registros (pagos recibidos, pagos hechos, cartera).
  La plataforma debe ser "muy intuitiva, que simplemente haga clics" (Andrés, 48:35).
- Una **contadora** externa hace la contabilidad, el balance y la declaración de IVA con las facturas electrónicas.
  Hoy recibe hojas del Excel (ingresos del mes, egresos del mes).
- **Andrés** (primo de Johan) construye la plataforma ("mini CRM") por iteraciones semanales, revisándolas con Johan.

## 2. Volumen (año 2026, según los Excel)

| Dato | ZËO | JB |
|---|---|---|
| Trabajos registrados | 105 | 52 |
| Valor neto | ~$232 M | ~$34,5 M |
| Pagos a proveedores (hoja PROV) | 191 filas (incluye algunos de JB) | — |
| Clientes distintos (ambas) | 47 | |
| Proveedores distintos | 35 | |

Son cifras del importador v1, con supuestos de limpieza (ver `DATA_MIGRATION.md`). No son cifras contables.

## 3. Cómo trabaja hoy (resumen)

1. El cliente pide una **cotización**; Johan la arma en Excel (ítems × cantidad × días × tarifa, transporte,
   opción de "sumar retenciones", IVA). Tarifas ya negociadas con proveedores (p. ej. paga $300.000 por asistencia y
   cobra $600.000).
2. Si la aprueban, la **agenda en Google Calendar**.
3. Cuando el trabajo está aprobado o hecho, la mamá lo pasa al **Excel "control general"** (hoja 2026 GENERAL),
   mirando el calendario y la cotización.
4. Se emite la **factura** (o cuenta de cobro); su fecha es la "fecha de radicado". Los clientes pagan **a 60–90 días**.
5. Lo que deben se copia a la hoja **CARTERA**, por cliente, para cobrar y mandar consolidados.
6. Cuando pagan: se anota en **INGRESOS MES**, se actualiza la fila en 2026 GENERAL y se pinta de azul en CARTERA.
7. Lo que se debe a cada proveedor por trabajo va en la hoja **PROV**; Johan consolida a mano por proveedor y paga.
   Cada pago sale en **EGRESOS MES**.
8. El IVA de cada factura se anota en **CONTROL IVA** para **separar esa plata** ("no es mía, es de la DIAN").
9. **GASTOS FIJOS MES** lleva arriendo, servicios, internet. **BALANCE** lo hace la contadora.

## 4. El problema

- **Mucha manualidad y doble digitación**: el mismo trabajo se copia en 3–5 hojas; un pago se anota en varias.
- **Sin vencimientos ni alertas**: no se ve qué factura está por vencer o vencida (Johan, 19:42) ni qué se le debe
  a cada proveedor y cuándo.
- **Búsqueda manual** con filtros de Excel ("río representa septiembre" debería salir con buscar, 21:48).
- **No se sabe la rentabilidad** de cada trabajo de forma directa: el ingreso está en 2026 GENERAL y el costo en PROV.
- **Datos inconsistentes**: bancos escritos de varias formas (BC, B/C, RAPPY), fechas como texto, totales mensuales
  con rangos rotos, dos Excel (ZËO y JB) que se enredan (un trabajo de JB cuyo proveedor factura a ZËO).
- Riesgo de perder el control del **IVA cobrado** que debe reservarse.

## 5. Qué busca la plataforma

Un sistema web en la nube (dominio propio, no hosting gratuito) donde **un solo registro** alimente todo:
cotización → proyecto → programación → costos → facturación → recaudo → cartera → rentabilidad,
con filtro ZËO/JB, alertas de vencimiento, control de IVA y un **tablero que se entienda en 10 segundos**.

## 6. Fuera de alcance por ahora

- **Inventario de equipos**: acordado dejarlo para después (Andrés, 40:37).
- **Cruce con la DIAN por CUFE** para auditar compras/ventas: idea mencionada para "más adelante" (31:21).
- **Balance contable / declaración de IVA**: los hace la contadora; la plataforma no reemplaza la contabilidad.
- **Emisión de factura electrónica**: se sigue emitiendo en el facturador de la DIAN; aquí solo se registra.

## 7. Personas

| Persona | Rol en el negocio | Uso esperado de la plataforma |
|---|---|---|
| Johan | Dueño, cotiza y negocia | Todo; tablero, cotizaciones, rentabilidad |
| Mamá de Johan | Registro diario | Registrar proyectos, pagos recibidos, pagos a proveedores, cartera |
| Contadora | Contabilidad externa | **Por confirmar** si entra a la plataforma o recibe reportes |
| Andrés | Desarrollador | Administración técnica |
