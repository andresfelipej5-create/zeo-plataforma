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
2. Agregar ítems con categoría (asistencia, equipo, transporte…), cantidad y valor unitario.
   **Total del ítem = cantidad × valor unitario + cantidad × valor unitario × 50 % × días de viaje** (D-31).
   Los días normales se registran solo como información para el cliente (duración del trabajo) y **no multiplican
   el valor** (T-27). Ejemplo: 2 asistentes × 600.000 con 2 días de viaje = 1.200.000 + 1.200.000 = 2.400.000.
   Para cada ítem, opcional: fuente (propio/proveedor), proveedor y costo estimado → permite ver el margen esperado.
3. El sistema calcula subtotal, retenciones (si se marca "sumar retenciones"), IVA (solo si la empresa es
   responsable de IVA) y total. **Fórmula exacta de "sumar retenciones": pendiente P-08.**
4. Estados: Borrador → Enviada → Aprobada / Rechazada (o Anulada). Si el cliente cambia algo **después de
   aprobar**, se usa «Ajustar»: se crea la versión siguiente (`…-v2`) en borrador con los mismos ítems; al aprobarla,
   la anterior queda **Reemplazada** y el proyecto toma el valor y el desglose nuevos (D-32). No se aprueba una
   versión que valga menos de lo ya facturado.
5. Exportar PDF con logo (etapa posterior; logo pendiente P-16).

## P2. Aprobar y crear el proyecto

**Hoy.** Al aprobarse, Johan agenda en Google Calendar y luego la mamá crea la fila en 2026 GENERAL
mirando calendario + cotización. Si cambian cosas (más asistentes, más equipo), Johan modifica la cotización
y luego el Excel.

**Futuro.** Al marcar la cotización como Aprobada, el sistema crea el **proyecto** con cliente, referencia,
empresa, valor neto (= subtotal de la cotización, o total antes de IVA si se sumaron retenciones: ver P-08)
y **desglose por categoría** calculado desde los ítems. Cambios después de aprobada: nueva versión de la
cotización (D-32); el proyecto es el mismo y se actualiza al aprobarla.

**Estados del proyecto (D-20, construido E3-4).** Programado → En curso («Empezó el trabajo») → Realizado. Se
puede cancelar si está programado o en curso (si tiene facturas vigentes, primero se anula la factura). «Volver a
programado» corrige un clic equivocado.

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

**Construido (etapa 4).** Los costos se registran en la ficha del proyecto (a mano o «traídos» de la cotización:
uno por proveedor y concepto, con cantidad × costo estimado, revisables antes de guardar). En «Costos y pagos» se ve
lo que se debe por proveedor, con lo vencido primero; «Pagar» deja marcar todo, un mes o algunos costos y hacer
abonos. El valor del pago lo suma el sistema; un pago sale de una sola empresa (ZËO o JB) y nunca pasa lo que se
debe. Un pago mal registrado se anula (Administrador) y los saldos vuelven. Vencimiento = fecha del servicio + días de
crédito; proveedores «mensual» o «cuando el cliente pague»: sin fecha por ahora (P-34). Decisiones T-36..T-39.

**Ajustes para migrar (E8-0, D-36; reglas listas en el sistema, pantallas pendientes).**
- **Empresa que paga** (B-5): ZËO paga costos de trabajos de JB (D-13). El costo queda en la empresa que lo paga; si
  no se dice, la del trabajo.
- **Retenciones al proveedor** (B-4): al pagar, ZËO puede descontarle RTE FTE y RTE ICA. Lo retenido baja lo que se
  le debe, pero no es dinero que salió: el pago vale solo el dinero. La tarifa de fuente es distinta de la que los
  clientes le retienen a ZËO (D-39): 4 % por servicios si el proveedor declara renta y 6 % si no (parámetros
  `RF_SERV_D` y `RF_SERV_ND`, con vigencia; bases y fechas por confirmar con la contadora, P-80). Lo retenido se
  declara cada mes en el formulario 350: la migración lo cuadra contra lo declarado (C-16).
- **Por confirmar** (B-9): costos que el Excel da por pagados sin un egreso que lo pruebe. No se inventa el pago:
  siguen debiéndose, pero «Por pagar» los muestra aparte hasta que Johan diga si se pagaron (T-49).

## P5. Facturar

**Hoy.** Factura electrónica en el facturador gratuito de la DIAN (ZËO) o cuenta de cobro (JB). En el Excel:
No FAC, V FAC (neto × 1,19 en ZËO), IVA, FECHA RAD (fecha de emisión/envío). A veces un trabajo de enero se factura
en abril porque el cliente lo pide. Un trabajo puede tener varias facturas (ej. "ZEO89,90,91,92").

**Futuro.** Desde el proyecto se registra el **documento de cobro**: tipo (factura/cuenta de cobro, según empresa),
número, fecha de emisión, subtotal, IVA (19 % si ZËO; 0 si JB), total y retenciones esperadas.
El vencimiento se calcula con el plazo del cliente (30 días si no tiene, D-18). El CUFE es opcional (se llena solo al cargar el .zip de la DIAN).

**Con el .zip de la DIAN (E5-3, T-53).** Después de hacer la factura en la DIAN, la administradora abre «Registrar
una factura» y toca «Cargar el .zip de la DIAN» (el mismo .zip que le llega al cliente, con el PDF y el XML). El
sistema lee el XML y llena número, fecha, valor antes de IVA, días para pagar y notas, muestra cliente, IVA, total,
retenciones informadas, detalle y si la DIAN la validó, y elige el trabajo del cliente al que le falta por facturar
justo ese valor (si hay varios, ella elige). Si algo no cuadra (la DIAN no la validó, el cliente no tiene ese NIT en
la plataforma, ya estaba registrada, o el IVA o el total no coinciden con el cálculo) lo dice y no deja registrar.
El archivo no se guarda: solo se toman sus datos. También acepta el .xml suelto. Diferencias pequeñas de redondeo
de la DIAN (IVA hasta ±5 pesos, total hasta ±2) se aceptan y se guarda el IVA de la factura (D-40). Bloquea también
una factura del ambiente de pruebas, un CUFE que no coincide con el de la respuesta de la DIAN, y facturas con otros
impuestos (INC, ICA) o con varias tarifas de IVA; avisa (sin bloquear) el dígito de verificación, la resolución de
numeración por vencer o con pocos números, descuentos o anticipos, y las observaciones de la DIAN.

**Una o varias facturas, un solo botón (T-55).** En «Facturación» toca «Registrar facturas» y arrastra (o elige)
uno o varios archivos: el .zip que llega de la DIAN, el .xml, o un .zip con muchas; no hace falta comprimirlos (los
PDF se ignoran). Si una factura necesita más (repartirla en varios trabajos, cambiar el plazo) toca «Ajustar en el
formulario». Para una cuenta de cobro de JB, o sin archivo, toca «Escribirla a mano». Si el cliente de la factura no está en la
plataforma, la factura igual queda lista: al tocar «Registrar» se crean solos el cliente (con los datos de la factura)
y un trabajo con su valor (D-41). El sistema lee cada una por separado, la revisa igual que
arriba y la deja *lista* (con el trabajo elegido solo, si uno coincide justo con lo que le falta por facturar),
*elegir trabajo*, *ya registrada*, *no se puede registrar* o *no se pudo leer*. Ella revisa, elige el trabajo de
las que faltan y toca «Registrar N facturas». Las que fallen no impiden registrar las demás; al final ve cuáles
quedaron registradas y por qué no las otras.

**Construido (etapa 5, T-41).** En `/facturacion` («Registrar una factura») o en la ficha del proyecto: se escribe
el número (basta `124`: el sistema lo vuelve `ZEO124`; en JB `5` → `CC005`), la fecha de emisión y el valor antes de
IVA (propone lo que falta por facturar del proyecto). Antes de guardar, el sistema muestra tipo, IVA, total,
vencimiento y retenciones que el cliente suele descontar. Sin plazo del cliente se usan 30 días (D-18) y
la pantalla lo dice. Un número de factura repetido en la misma empresa se rechaza. Una **cuenta de cobro** con un
número ya usado (pasa en el histórico de JB) se guarda solo si la persona lo confirma, y desde la fecha de corte ya
no (B-2, D-37). Una factura mal registrada se anula (Administrador) solo si no tiene pagos; al anularla se puede
decir cuál la reemplaza (B-7).

**Factura que cubre varios trabajos (D-26, construido).** Algunos clientes reciben una factura del mes con varios
trabajos (ej. ZEO119: 4 trabajos). Al registrarla se marca «Esta factura cubre también otros trabajos de este
cliente» y se pone cuánto (antes de IVA) corresponde a cada uno; el total de la factura es la suma. Así cada trabajo
sabe cuánto se le facturó y cuánto le falta, y la rentabilidad por trabajo no se infla. La factura sigue siendo una
sola deuda del cliente: se paga y se ve en cartera completa.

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

**Construido (etapa 6, T-42, T-43).**
- **Registrar pago de un cliente** (Cartera → Por cobrar, una factura, o la ficha del proyecto): se elige el
  cliente, se marcan sus facturas pendientes (de la más vencida a la más reciente) y cada una viene con el dinero y
  las retenciones sugeridas; se pueden cambiar (abonos). Se elige fecha y cuenta. Entra a una sola empresa; el valor
  recibido lo suma el sistema. Nada puede pasar el saldo. Un pago mal registrado se anula (Administrador).
- **Cartera** (`/cartera`) es el centro de control (T-40): *Resumen* (le deben, debe, diferencia, dinero que entró y
  salió por mes, lo que vence en 30 días, alertas, clientes que más deben y proveedores a los que más se les debe);
  *Por cobrar* y *Por pagar* (tarjetas, estado, edades de mora, ranking por valor/antigüedad/vencimiento y la lista;
  tocar un gráfico filtra); *Pagos hechos y recibidos* (historiales y consolidado de un proveedor). Los filtros
  (periodo, estado, mora, búsqueda, cliente o proveedor) se combinan y cambian todo a la vez.
- Cada factura o costo muestra su historial: pagos y abonos, retenciones y el saldo que quedó después de cada uno.
- «Su día» avisa cuando hay facturas vencidas o por vencer, además de los pagos a proveedores.

**Cobros sin factura (E8-0, B-3, D-12; reglas listas, pantalla pendiente).** Un pago puede entrar por banco (con
cuenta), en efectivo o en canje. Un trabajo que se cobró sin factura recibe el pago directo, solo si no tiene factura
ni cuenta de cobro vigente, sin retenciones y sin pasar su valor. En el flujo de Cartera el efectivo cuenta como
dinero que entró y el canje no (T-48).

## P7. Controlar el IVA

**Hoy.** CONTROL IVA: IVA de cada factura emitida en el mes, aunque no la hayan pagado. Johan pide un consolidado:
"IVA facturado a la fecha, IVA recibido, IVA por recibir" para saber cuánto debe estar guardado (32:46).
La contadora calcula el IVA real a pagar (ventas − compras). La plataforma **no** reemplaza ese cálculo.

**Futuro.** Reporte por periodo (mes de emisión): IVA facturado, IVA de lo ya recaudado, IVA por recibir.
IVA recibido en pagos parciales (D-28): depende del pago. A veces se aparta todo el IVA con el primer pago; si el
pago financia el proyecto, el IVA se recibe al final. Se elige al registrar el pago.

**Hecho (T-67, módulo `tributario`, pantalla «Control tributario»).** Todo son **estimados** para saber cuánto
reservar; el valor que se declara lo confirma la contadora (la plataforma guarda lo declarado y una foto del cálculo).

| Cifra | Fórmula | De dónde sale |
|---|---|---|
| IVA generado | Σ IVA de documentos **emitidos** por fecha de emisión (los anulados no suman; se listan) | `DocumentoCobro` |
| IVA recibido | por pago: `cubierto = valor aplicado + retenciones + otras deducciones`; IVA del pago según el modo (D-28): proporcional (`cubierto × IVA / total`), primero el IVA, o al final; el último pago completa el IVA exacto | `RecaudoAplicacion`, `AsignacionIvaRecaudo` |
| IVA por cobrar | IVA de las facturas con saldo − IVA ya asignado a sus pagos | facturas con saldo |
| IVA descontable | solo compras **validadas** por el contador; con factura electrónica = «podría descontarse»; sin ella = «falta soporte»; se puede mover a un periodo posterior | `FacturaEgreso` + `RevisionIvaCompra` |
| IVA estimado por pagar | generado − descontable validado − retención de IVA verificada ± ajuste (con nota); si da negativo es saldo a favor | por periodo legal (bimestral/cuatrimestral del perfil) |
| Retenciones a favor | las que los clientes descuentan al pagar (fuente, ICA y la parte de «otras deducciones» que se marque como reteIVA); base = `cubierto × subtotal / total` | `RecaudoAplicacion` + `VerificacionRetencion` |
| Retenciones por pagar | las que la empresa practica a proveedores (pagos de costos y egresos con retención); + autorretención si aplica | `PagoProveedorAplicacion`, `Egreso` |
| ICA | ventas del periodo × tarifa por mil registrada (por validar) | `ReglaTributaria` ICA |
| Renta (solo sociedades) | (ventas − costos y gastos sin impuestos, retiros ni créditos) × tarifa, repartida en las cuotas; aproximación gruesa | `ReglaTributaria` RENTA |
| Debo aproximadamente | Σ saldo (estimado o declarado − pagado) de las obligaciones ya iniciadas y no pagadas | `ObligacionTributaria` |
| Recomendado reservar | lo mismo, agrupado por reserva (IVA, retenciones, renta, ICA); diferencia = recomendado − saldo de la reserva | `ReservaTributaria`, `MovimientoReserva` |

Estados de una obligación (calculados): pagada (pagos ≥ valor), declarada (falta pagar), por verificar, vencida
(fecha pasada), vence pronto (15 días o menos), pendiente, sin fecha oficial. Las fechas salen del calendario oficial
por el último dígito del NIT (`VencimientoOficial`). Detalle de reglas y fuentes en `DECISIONS.md` T-67; dudas en P-91.

## P8. Medir rentabilidad

**Hoy.** No existe un reporte; Johan lo sabe porque negocia tarifas.

**Futuro.** Por proyecto: ingreso (valor neto) − costos de proveedores = margen y % de margen.
Agregado por cliente, mes y empresa. No incluye gastos fijos (eso sería utilidad de la empresa; etapa posterior).
**Construido (E7-1, T-59).** Ganancia = valor del trabajo antes de IVA − costos vigentes de proveedores de ese trabajo.
El mes es el del trabajo; los cancelados no cuentan; los no realizados se marcan (pueden llegar más costos). El
equipo propio no genera costo (D-07). El % de un grupo se calcula sobre sus sumas. Pantalla `/rentabilidad` y
tarjeta «Cuánto deja» en la ficha del trabajo.

## P9. Gastos fijos y otros egresos (primera versión, D-21)

**Hoy.** EGRESOS MES (todo pago que sale: servicios, proveedores, préstamos, créditos, tarjeta) y GASTOS FIJOS MES
(arriendo oficina, servicios públicos de dos sedes, internet, telefonía…).
**Futuro.** Registro de egresos con categoría, gastos fijos planeados por mes y movimientos de tesorería (préstamos,
traslados entre cuentas, retiros personales). El cliente lo pidió en la primera versión (D-21); etapa 10.

**Construido (E10-1, T-51).** Menú «Egresos»: se registra cada salida con empresa, fecha, categoría, qué se pagó, a
quién, valor y de qué cuenta salió (o «otro medio»). La pantalla muestra lo que salió en el mes y en qué se fue, por
categoría. Reglas:
- El pago de un costo de un trabajo **no** es un egreso: va en Cartera › Por pagar (si no, se contaría dos veces). Si
  se elige un proveedor con costos por pagar, la pantalla lo advierte.
- Un egreso registrado por error se anula (solo el Administrador); no se borra y deja de sumar.
- **Gastos fijos (E10-2, T-52).** Pestaña «Gastos fijos del mes»: cada gasto que se repite (arriendo, internet…)
  tiene un valor mensual y, si se quiere, un día de pago. «Preparar el mes» los pone en el plan del mes; el valor de un
  mes se puede ajustar sin cambiar los demás. Al registrar un egreso se elige qué gasto fijo paga (o desde la fila,
  «Registrar pago», que propone lo que falta). La pantalla dice cuánto se planeó, cuánto se pagó, cuánto falta y qué
  está atrasado (pasó su día de pago).
- **Facturas de proveedores (T-56).** «Registrar egresos» recibe uno o varios XML/.zip de la DIAN que le llegan a ZËO
  o JB (o se registra a mano lo que no tiene factura). El sistema lee cada factura, crea el proveedor si no está y
  propone la categoría de la última vez. Cada factura es un **gasto de la empresa** (queda en «Facturas por pagar»,
  con antes de IVA, IVA y total aparte) o el **costo de un trabajo** (queda en Cartera › Por pagar, como siempre). Una
  factura por pagar se paga tocándola: «Registrar el pago» propone lo que falta; si se le retuvo algo al proveedor se
  escribe la retención y el valor que sale se ajusta solo. La retención baja lo que se debe pero no es dinero que
  salió. No se paga más de lo que falta; una factura con pagos no se anula. La retención no se calcula sola (P-89).
- **En Cartera (E10-4, T-58).** «Por pagar» muestra también las facturas de proveedores de Egresos (marcadas «Gasto de la empresa»); se pagan desde ahí. En el resumen, «Salió» suma los pagos a proveedores de los trabajos y los egresos; la tabla los separa.
- Pendiente: préstamos, aportes y traslados (E10-3). Retiros
  personales del socio: categoría creada, por confirmar (P-48).

## Reglas de negocio confirmadas

| # | Regla | Fuente |
|---|---|---|
| RN-01 | Un registro único para ZËO y JB, diferenciado por empresa (filtro) | Reunión 55:08 |
| RN-02 | IVA 19 % sobre el valor neto en ZËO | Reunión 6:36, Excel V FAC |
| RN-03 | JB (persona natural) no cobra IVA y siempre emite cuenta de cobro; ZËO factura con IVA (factura electrónica DIAN) | Excel JB, cliente (D-15) |
| RN-04 | Retención en la fuente 4 % por servicios; ReteICA 0,966 % (lo que los clientes le retienen a ZËO; desde 2025, D-38). A los proveedores: 4 % declarante / 6 % no declarante (D-39) | Cotización, reunión 5:44, D-38, D-39 |
| RN-05 | Valor recibido = lo que entra al banco, ya con retenciones descontadas | Reunión 7:00 |
| RN-06 | La fecha que manda para impuestos y vencimientos es la de emisión de la factura | Reunión 25:59 |
| RN-06b | En lo histórico manda la factura electrónica de la DIAN: si no coincide con el cálculo de la plataforma, no se carga hasta revisarla. Al registrar desde la plataforma se aceptan las tolerancias de la DIAN (IVA ±5, total ±2) y se guarda el IVA de la factura | D-38, D-40 |
| RN-07 | Días de crédito de proveedores: campo manual por ahora | Reunión 53:04 |
| RN-08 | El equipo propio no genera costo en el proyecto | Reunión 14:04 |
| RN-09 | Un trabajo pagado sale de la cartera, pero el historial se conserva | Reunión 23:04–23:17 |
| RN-10 | Los conceptos son casi siempre los mismos, pero pueden aparecer nuevos (impresión, obra, espacio) | Reunión 3:44, 8:28 |
