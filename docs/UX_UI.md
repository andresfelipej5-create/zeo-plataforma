# Lineamientos de diseño y experiencia de usuario

## 1. Para quién diseñamos

La usuaria principal del día a día es la **mamá de Johan**: no es técnica, hoy trabaja con colores en Excel y se
confunde sin ellos (17:33). Requisito de la reunión: **"que simplemente haga clics, la menor manualidad posible"**.
Johan quiere ver el estado del negocio **en 10 segundos** (47:48).

## 2. Principios

1. **Una tarea, una pantalla, un botón principal.** "Registrar pago", "Nueva cotización", "Pagar a proveedor".
2. **Nunca escribir lo que el sistema ya sabe.** Totales, IVA, retenciones, vencimientos y saldos se calculan.
   Clientes y proveedores se eligen de una lista con búsqueda (y se pueden crear desde ahí mismo).
3. **Lenguaje del negocio**, en español de Colombia: "cartera", "por cobrar", "radicado", "cuenta de cobro",
   "asistencia", "equipo". Nada de términos técnicos.
4. **Color con significado** (reemplaza los colores del Excel), siempre acompañado de texto o ícono:
   - Verde `exito`: pagado / al día. · Ámbar `alerta`: por vencer (≤ 7 días, umbral por confirmar).
   - Rojo `peligro`: vencido. · Gris: borrador / anulado.
5. **Filtro ZËO / JB / Ambas siempre visible** en la barra superior, recordado entre sesiones.
6. **Búsqueda global**: un campo que encuentra por cliente, referencia, número de factura o mes.
7. **Confirmar antes de lo irreversible** (anular, aprobar) con resumen de lo que va a pasar.
8. **Errores claros y en el lugar**: junto al campo, diciendo cómo corregir ("El valor supera el saldo de la factura: $1.250.000").
9. **Deshacer cuando se pueda** en vez de preguntar dos veces.

## 3. Estilo visual

- Tokens en `frontend/src/index.css` (`@theme`): `fondo`, `superficie`, `tinta`, `tinta-suave`, `borde`, `marca`,
  `acento`, `exito`, `alerta`, `peligro`. **No usar colores sueltos** en componentes; si falta uno, se agrega al tema.
- Estética sobria (fotografía publicitaria): fondo claro, negro de marca, un acento azul para acciones.
  Logo y colores oficiales de ZËO: **pendiente** (P-16).
- Tipografía del sistema (Inter si está disponible). Texto base 16 px; nunca menos de 14 px.
- Áreas de clic de al menos 44 px de alto. Espaciado generoso.
- **Dinero**: alineado a la derecha, formato `$ 1.234.567` (sin decimales), con `formatoPesos()`.
- **Fechas**: `03 dic 2026` con `formatoFecha()`. Entrada con selector de fecha.

## 4. Estructura de pantallas

- **Menú lateral** con los módulos en el orden del flujo: Inicio, Clientes, Cotizaciones, Proyectos, Calendario,
  Costos y proveedores, Facturación, Cartera y recaudo, Rentabilidad.
- **Listas**: tabla con búsqueda, filtros por mes/estado y totales al pie. Clic en una fila abre el detalle.
- **Detalle de proyecto** como "ficha central": datos, desglose, programación, costos, documentos de cobro, pagos
  y margen, todo en una misma vista con pestañas. Desde aquí se dispara cada paso siguiente del flujo.
- **Formularios**: una columna, campos agrupados, el botón principal abajo a la derecha y fijo en pantallas largas.
- **Tablero (Inicio)**: tarjetas con: por cobrar (y vencido), por pagar (y vencido), IVA a reservar del mes,
  ingresos facturados del mes, recaudado del mes, margen del mes; lista "requiere atención" (vencidos y por vencer).

## 5. Accesibilidad

- Etiquetas `<label>` en todos los campos (las pruebas buscan por etiqueta).
- Contraste AA. Estados no solo por color.
- Navegable con teclado; foco visible.

## 6. Componentes a construir (etapa 1)

`Boton`, `CampoTexto`, `CampoDinero` (entrada con separador de miles, envía texto decimal), `CampoFecha`,
`SelectorBuscable` (clientes/proveedores con "crear nuevo"), `Tabla` (orden, totales), `Insignia` de estado,
`Tarjeta` de indicador, `Dialogo` de confirmación, `SelectorEmpresa`.
