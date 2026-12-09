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

- Tokens en `frontend/src/index.css` (`@theme`, rediseño T-54). **No usar colores sueltos** en componentes; si falta
  uno, se agrega al tema.
  - Neutros cálidos: `fondo`, `superficie`, `sutil` (zonas secundarias), `hundido` (controles y esqueletos),
    `borde`, `borde-fuerte`, `tinta`, `tinta-suave`, `tinta-tenue`.
  - Identidad: `marca` (negro, solo logo, menú activo y empresa ZËO) y `sobre-marca`.
  - Acción: `acento` (índigo, botón principal, enlaces, foco), `acento-hover`, `acento-suave`, `sobre-acento`.
  - Estados: `exito`, `alerta`, `peligro`, cada uno con su `-suave` para fondos. `sobre-color` = texto sobre color.
  - Radios `md`…`2xl`; sombras `tarjeta`, `elevada`, `flotante`, `panel`; curvas `ease-salida` y `ease-entrada`.
- Estética sobria (fotografía publicitaria): fondo claro y cálido, negro solo para identidad, índigo para acciones.
  Logo y colores oficiales de ZËO: **pendiente** (P-16).
- Tipografía del sistema (Segoe UI Variable en Windows; `font-sans` y `font-display`). Texto base 16 px; nunca menos
  de 14 px. Títulos de página 28 px.
- **Iconos**: una sola familia, [Lucide](https://lucide.dev) (`lucide-react`), siempre a través de
  `components/Icono.tsx` (`<Icono nombre="…" />`, trazo 1,75). No usar emojis ni flechas de texto (← →).
- Áreas de clic de al menos 44 px de alto. Espaciado generoso.
- **Dinero**: alineado a la derecha, formato `$ 1.234.567` (sin decimales), con `formatoPesos()`.
- **Fechas**: `03 dic 2026` con `formatoFecha()`. Entrada con selector de fecha.

## 4. Estructura de pantallas

- **Menú lateral agrupado** (T-54, `app/modulos.ts`): *Día a día* (Inicio, Calendario), *Ventas*
  (Cotizaciones, Proyectos, Facturación), *Dinero* (Cartera, Egresos, Rentabilidad) y *Terceros* (Clientes, Proveedores).
  Cada módulo con su icono y la marca "Pronto" si aún no está construido. El botón de la barra superior **oculta el
  menú** (queda solo con iconos); la preferencia se recuerda (`app/useMenuColapsado.ts`).
  **En el celular** (< 768 px) el menú es un cajón que se abre con «Abrir menú» y se cierra al elegir un módulo,
  con Escape o tocando fuera.
- **Barra superior**: miga de pan *grupo › módulo*, selector de empresa, campana de recordatorios y menú del
  usuario (con «Salir»). Las fichas tienen «‹ Volver a la lista» (`EnlaceVolver`).
- **Mensajes de «Listo»**: notificaciones flotantes abajo a la derecha (`notificar()`), se van solas a los 6 s y se
  detienen mientras el mouse o el foco están encima. Los errores que la persona debe corregir siguen en un `Aviso`
  dentro del formulario.
- **Animaciones** (pedidas por Andrés, 2026-12-06): suaves y cortas (≤ 0,45 s), siempre con `motion-safe:` para
  respetar "reducir movimiento". Tokens `animate-aparecer` y `animate-deslizar` en `index.css`. El logo "ZËO"
  (`app/Logo.tsx`, provisional hasta P-16) aparece letra por letra y reacciona al pasar el mouse; los módulos del
  menú entran escalonados y el icono crece levemente al pasar el mouse.
- **Listas**: tabla con búsqueda, filtros por mes/estado y totales al pie. Clic en una fila abre el detalle.
- **Detalle de proyecto** como "ficha central": datos, desglose, programación, costos, documentos de cobro, pagos
  y margen, todo en una misma vista con pestañas. Desde aquí se dispara cada paso siguiente del flujo.
- **Formularios**: una columna, campos agrupados, el botón principal abajo a la derecha y fijo en pantallas largas.
- **Formularios largos guiados** (patrón de cotizaciones, revisión con Andrés 2026-12-06): pasos numerados con una
  pregunta sencilla por paso ("¿Para quién es?", "¿Qué se cobra?") y una guía corta debajo; las guías se pueden
  ocultar (`lib/useAyudas.ts`, se recuerda). Lo opcional va plegado ("Más detalles"). Al lado, un panel fijo con
  totales y la lista "Falta por llenar". Lo interno (costos, proveedores) se marca "solo para ZËO".
- **Números**: al tocar un campo de cantidad/días se selecciona todo (lo escrito reemplaza el valor). Toda cifra
  calculada muestra su operación ("2 unidades × $ 500.000 × 3 días = $ 3.000.000"). Siempre pesos colombianos (COP).
- **Fases de un documento**: línea de pasos (preparar → enviar → respuesta) y UN siguiente paso claro con botones
  grandes («La aprobó» / «La rechazó»). Lo destructivo (anular) va abajo y discreto, con confirmación.
- **Historial**: tarjetas de resumen, pestañas por estado con conteo, filtros que se aplican solos (sin botón
  "Buscar"), períodos rápidos (este mes, año pasado…) y «Quitar filtros». Los filtros quedan en la dirección.
- **Tablero (Inicio)**: tarjetas con: por cobrar (y vencido), por pagar (y vencido), IVA a reservar del mes,
  ingresos facturados del mes, recaudado del mes, margen del mes; lista "requiere atención" (vencidos y por vencer).

## 5. Accesibilidad

- Etiquetas `<label>` en todos los campos (las pruebas buscan por etiqueta).
- Contraste AA. Estados no solo por color.
- Navegable con teclado; foco visible.

## 6. Componentes (`frontend/src/components/`, construidos en la etapa 1)

Úselos siempre en lugar de HTML suelto, para que todo se vea y se comporte igual.

| Componente | Para qué |
|---|---|
| `Boton` | Variantes `principal` (índigo), `secundario`, `fantasma`, `peligro`, `enlace`; `tamano` md/sm; `icono`; `cargando` muestra un indicador y "Guardando…" |
| `CampoTexto`, `AreaTexto` | Texto con etiqueta, ayuda y error accesibles (`aria-invalid`, `aria-describedby`) |
| `CampoSelect` | Pocas opciones fijas (con `opcionVacia` opcional) |
| `CampoDinero` | Muestra `$ 1.234.567` y entrega `"1234567.00"`; coma para centavos; nunca usa float |
| `CampoFecha` | Selector nativo; entrega `AAAA-MM-DD` |
| `SelectorBuscable` | Listas largas con búsqueda (sin tildes), teclado y "Crear «…»" |
| `Tabla` | Columnas tipadas, orden por encabezado, totales al pie, fila clicable (también con Enter); filas esqueleto al cargar, estado vacío y tarjetas en el celular |
| `Paginador` | "Mostrando 51–100 de 230" con Anterior/Siguiente |
| `Insignia`, `Aviso`, `Tarjeta` | Estado con color + texto; mensajes; indicadores del tablero |
| `Dialogo` | Confirmación antes de lo importante; foco en "Cancelar" y Escape para cerrar |
| `PanelLateral` | Panel que entra por la derecha (crear/editar sin salir de la lista); `pie` para los botones |
| `useCapaModal` | Lo comparten `Dialogo`, `PanelLateral` y el cajón del celular: foco atrapado, Escape solo en la capa de arriba, sin scroll de fondo, devuelve el foco al cerrar |
| `Casilla`, `EncabezadoPagina` | Casilla con área amplia; título + descripción + acciones |
| `EnlaceVolver`, `EnlaceIr` | Regresar a la lista; ir a otra página (con su flecha de icono) |
| `Pestanas` | Variante `vistas` (subrayado, cambia de vista) y `filtro` (chips con conteo); flechas del teclado |
| `BarraFiltros` | Fila de filtros con «Quitar filtros» |
| `notificar()` + `ZonaNotificaciones` | Mensajes de «Listo» flotantes (`components/notificar.ts`) |
| `Esqueleto`, `CargandoBloque`, `CargandoFicha` | Mientras llegan datos (con texto «Cargando…» para lector de pantalla) |
| `EstadoVacio` | Lista vacía con icono, explicación y acción sugerida |
| `MenuDesplegable` | Menú pequeño de acciones (menú del usuario) |
| `SelectorEmpresa` | En `features/empresa/`: ZËO / JB / Ambas en la barra superior (control segmentado) |

Patrón de pantalla de un módulo (ver `features/clientes/`): `types.ts`, `api.ts` (hooks de TanStack Query),
`<Modulo>sPage.tsx` (lista), `<Modulo>FichaPage.tsx` (crear/ver/editar) y `<Modulo>Form.tsx` (formulario con
errores del servidor por campo vía `erroresDeApi()`).
