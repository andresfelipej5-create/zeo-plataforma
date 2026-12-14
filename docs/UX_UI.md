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
   "asistencia", "equipo". Nada de términos técnicos. **Toda la plataforma le habla a la persona de «tú»** (T-68):
   «Elige el cliente», «Te deben», «Tu sesión se cerró», «No tienes permiso…»; también los mensajes del backend.
4. **Color con significado** (reemplaza los colores del Excel), siempre acompañado de texto o ícono:
   - Verde `exito`: pagado / al día. · Ámbar `alerta`: por vencer (≤ 7 días, umbral por confirmar).
   - Rojo `peligro`: vencido. · Gris: borrador / anulado.
5. **Filtro ZËO / JB / Ambas siempre visible** en la barra superior, recordado entre sesiones.
6. **Búsqueda global**: un campo que encuentra por cliente, referencia, número de factura o mes.
7. **Confirmar antes de lo irreversible** (anular, aprobar) con resumen de lo que va a pasar.
8. **Errores claros y en el lugar**: junto al campo, diciendo cómo corregir ("El valor supera el saldo de la factura: $1.250.000").
9. **Deshacer cuando se pueda** en vez de preguntar dos veces.

## 3. Estilo visual

- Tokens en `frontend/src/index.css` (`@theme`; T-54, identidad «blanco y negro de galería» T-61). **No usar colores
  sueltos** en componentes; si falta uno, se agrega al tema.
  - Neutros (grises sin tinte): `fondo`, `superficie`, `sutil` (zonas secundarias), `hundido` (controles, elegido,
    esqueletos), `borde`, `borde-fuerte`, `tinta`, `tinta-suave`, `tinta-tenue`.
  - Identidad: `marca` (negro: logo, empresa ZËO) y `sobre-marca`. El menú lateral usa los neutros (`superficie`,
    `borde`, `tinta`, `tinta-suave`, `hundido`) y `tinta`/`sobre-acento` para el módulo activo (T-63).
    Empresa JB: `jb` (gris medio, siempre con el texto «JB»). Festivos del calendario: `festivo` y `festivo-suave`
    (morado, siempre con el nombre del festivo; T-62).
  - Acción: `acento` (**negro**: botón principal, foco), `acento-hover`, `acento-suave` (gris de elegido),
    `sobre-acento`. Los enlaces `text-acento` se subrayan solos (regla en `@layer base`).
  - Estados: `exito`, `alerta`, `peligro`, cada uno con su `-suave` para fondos. `sobre-color` = texto sobre color.
    Excepción (T-64): el estado de las facturas en Facturación va solo en negro, grises y bordes (vencida = negro
    lleno con icono, pendiente = borde negro, abonada = gris, pagada = texto gris con icono, anulada = borde punteado
    y tachado), siempre con su nombre.
  - Animaciones de entrada con relleno `backwards`: al terminar no dejan un `transform` puesto (eso volvía a su
    contenedor la referencia de los paneles `fixed` y los encerraba en el contenido).
    **Son el único color de la interfaz** (además de los gráficos): así salta a la vista lo que pide atención.
  - Radios `md`…`2xl` (más rectos); sombras `tarjeta` (casi plana), `elevada`, `flotante`, `panel`; curvas
    `ease-salida` y `ease-entrada`.
- Estética de galería de fotografía: superficies planas separadas por borde, menú lateral blanco con el módulo activo en
  negro, y el saludo del inicio en letra grande angosta. Las tarjetas indicadoras solo llevan icono si muestran un estado.
  Logo oficial de ZËO: **pendiente** (P-16).
- Tipografía **Archivo** (OFL, `assets/fuentes/`, ancho variable 62–125 %): texto en ancho normal; títulos
  (`h1`–`h3`, `font-display`) al 87,5 %; cifras grandes y saludo con `font-stretch-condensed`. Texto base 16 px;
  nunca menos de 14 px. Títulos de página 32 px. Sin mayúsculas sostenidas en etiquetas nuevas.
- **Iconos**: una sola familia, [Lucide](https://lucide.dev) (`lucide-react`), siempre a través de
  `components/Icono.tsx` (`<Icono nombre="…" />`, trazo 1,75). No usar emojis ni flechas de texto (← →).
- Áreas de clic de al menos 44 px de alto. Espaciado generoso.
- **Dinero**: alineado a la derecha, formato `$ 1.234.567` (sin decimales), con `formatoPesos()`.
- **Fechas**: `03 dic 2026` con `formatoFecha()`. Entrada con selector de fecha.

## 4. Estructura de pantallas

- **Menú lateral agrupado** (T-54, `app/modulos.ts`): *Día a día* (Inicio, Calendario), *Ventas*
  (Cotizaciones, Proyectos, Facturación), *Dinero* (Cartera, Egresos, Rentabilidad, Control tributario) y *Terceros* (Clientes, Proveedores).
  Cada módulo con su icono y la marca "Pronto" si aún no está construido. El botón de la barra superior **oculta el
  menú** (queda solo con iconos); la preferencia se recuerda (`app/useMenuColapsado.ts`).
  **En el celular y la tableta vertical** (< 1024 px, T-69) el menú es un cajón que se abre con «Abrir menú» y se cierra al elegir un módulo,
  con Escape o tocando fuera.
  **Aspecto (T-63, `app/Navegacion.tsx`)**: fondo blanco con borde gris suave; módulo activo en negro con texto blanco
  (un solo fondo negro que se desliza de un módulo a otro); al pasar el mouse, gris claro; foco de teclado con el anillo
  negro común. Oculto: los nombres se desvanecen y aparecen en una etiqueta negra al lado (mouse o teclado). En el
  cajón del celular los módulos entran uno tras otro. Todo movimiento respeta «reducir movimiento». Contraste:
  `tinta-suave` sobre blanco ≈ 7,5:1 y sobre `hundido` ≈ 6:1; blanco sobre `tinta` ≈ 18:1 (AA).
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
- **Control tributario** (T-67, `/impuestos`): la primera pantalla responde solo tres preguntas («¿Cuánto debo
  aproximadamente?», «¿Cuánto tengo reservado?», «¿Qué debo hacer próximamente?»); debajo, alertas que se pueden
  marcar como revisadas, las cifras del periodo con su variación y los gráficos (solo si el periodo tiene dos meses o
  más). Toda cifra estimada se puede abrir para ver de dónde sale (desglose con signo y origen) y lo no confirmado
  lleva «Por validar». Las pestañas internas (IVA, Retenciones…) usan chips para el detalle. Como toda la
  plataforma, habla de **tú** (T-68).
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
| `Desplegable` | Lista nativa con el estilo de la plataforma y su flecha, para usar dentro de tablas y filas (la usa `CampoSelect`, T-65) |
| `CampoDinero` | Muestra `$ 1.234.567` y entrega `"1234567.00"`; coma para centavos; nunca usa float |
| `CampoFecha` | Selector nativo; entrega `AAAA-MM-DD` |
| `SelectorBuscable` | Listas largas con búsqueda (sin tildes), teclado y "Crear «…»" |
| `Tabla` | Columnas tipadas, orden por encabezado, totales al pie, fila clicable (también con Enter); filas esqueleto al cargar, estado vacío y tarjetas en el celular |
| `Paginador` | "Mostrando 51–100 de 230" con Anterior/Siguiente |
| `Insignia`, `Aviso`, `Tarjeta` | Estado con color + texto; mensajes; indicadores del tablero (en el celular, dos tarjetas por fila y cifra más pequeña; la última sola ocupa todo el ancho) |
| `Dialogo` | Confirmación antes de lo importante; foco en "Cancelar" y Escape para cerrar |
| `PanelLateral` | Panel que entra por la derecha (crear/editar sin salir de la lista); `pie` para los botones; `ancho` normal, amplio o extra (detalles con mucha información, T-64) |
| `useCapaModal` | Lo comparten `Dialogo`, `PanelLateral` y el cajón del celular: foco atrapado, Escape solo en la capa de arriba, sin scroll de fondo, devuelve el foco al cerrar |
| `Casilla`, `EncabezadoPagina` | Casilla con área amplia; título + descripción (en el ⓘ) + `resumen` **a la vista** (estado, empresa, fecha: nunca dentro del ⓘ, T-66) + acciones (la principal de última; desactivar/cancelar en `fantasma`) |
| `EnlaceVolver`, `EnlaceIr` | Regresar a la lista; ir a otra página (con su flecha de icono) |
| `Pestanas` | Variante `vistas` (subrayado, cambia de vista) y `filtro` (chips con conteo; en el celular, una sola fila que se desliza de lado); flechas del teclado |
| `BarraFiltros` | Fila de filtros con «Quitar filtros». La búsqueda por texto se aplica sola al dejar de escribir (`useDebounce`, 400 ms), sin botón (T-65). En el celular los campos se pliegan tras «Buscar y filtrar» con el número de filtros puestos (`activos`); toda lista la usa (T-66) |
| `notificar()` + `ZonaNotificaciones` | Mensajes de «Listo» flotantes (`components/notificar.ts`) |
| `Esqueleto`, `CargandoBloque`, `CargandoFicha` | Mientras llegan datos (con texto «Cargando…» para lector de pantalla) |
| `EstadoVacio` | Lista vacía con icono, explicación y acción sugerida |
| `ErrorCarga` | Cuando algo no carga: «No se pudieron cargar los clientes.», la causa en palabras sencillas (`mensajeDeError`: sin conexión, falla del servidor, sin permiso…) y «Intentar de nuevo». Toda lista, ficha y vista lo usa en vez de un aviso suelto (T-65) |
| `MenuDesplegable` | Menú pequeño de acciones (menú del usuario) |
| `SelectorEmpresa` | En `features/empresa/`: ZËO / JB / Ambas en la barra superior (control segmentado) |

Patrón de pantalla de un módulo (ver `features/clientes/`): `types.ts`, `api.ts` (hooks de TanStack Query),
`<Modulo>sPage.tsx` (lista), `<Modulo>FichaPage.tsx` (crear/ver/editar) y `<Modulo>Form.tsx` (formulario con
errores del servidor por campo vía `erroresDeApi()`).

Estados que toda pantalla cubre (T-65): **cargando** (esqueleto; al cambiar de módulo, barra fina arriba), **vacío**
(`EstadoVacio`), **error** (`ErrorCarga` con reintentar; si la página entera falla, `app/PaginaError.tsx`; una
dirección que no existe muestra «Esta página no existe») y **sesión vencida** (lleva al ingreso con un aviso y, al
volver a entrar, regresa a la misma pantalla). El título de la pestaña del navegador dice el módulo.

**Celular primero (T-69).** Se diseña para el dedo y una pantalla de 320–430 px y se amplía hacia la tableta y el
computador. Puntos de quiebre: `sm` 640 (tableta), `lg` 1024 (menú lateral fijo; antes es cajón), `xl` 1280.
Reglas que ya vienen de la base (`index.css`) y no hay que repetir en cada pantalla:
- Toda columna de una rejilla (`grid`) puede encogerse por debajo de su contenido (`min-width: 0`): un nombre largo con
  `truncate` ya no estira la página. En una fila `flex`, el hijo que se corta sigue llevando `min-w-0`.
- El texto `sr-only` no ensancha la página aunque esté dentro de un `truncate`.
- Casillas y opciones no se encogen; sin espera de doble toque ni destello gris al tocar; un correo o NIT largo se parte.
- `area-tactil`: zona de toque de 44 × 44 px solo en pantallas táctiles, sin cambiar el dibujo (ⓘ, enlaces dentro de
  un texto, «Volver», números del calendario).
- Encabezado: en el celular las acciones ocupan el ancho y un título largo (más de 32 letras) va más pequeño.
- Paneles y diálogos: menos margen lateral en el celular; la barra de botones respeta el borde inferior del teléfono.
- Pestañas: la elegida siempre queda a la vista en la fila que se desliza (sin barra gris en pantallas táctiles).
- Calendario: debajo de 1024 px lista por días (la cuadrícula de 7 columnas solo desde ahí); el periodo va en su
  propia línea y las vistas Mes / Semana / Día ocupan el ancho en el celular.
- Se puede agregar a la pantalla de inicio del celular y abre como aplicación (`public/manifest.webmanifest`).
Prueba: toda pantalla se revisa a 320, 375, 430, 768, 1024 y 1366 px sin desplazamiento horizontal.

Reglas de la segunda revisión (T-66): sin datos no se muestran gráficos en cero (basta la cifra y la lista); lo que falta por llenar se dice en tono neutro, no como alerta; los formularios largos en el celular llevan el total y «Guardar» en una barra fija abajo; los «Ver más» (`details`) usan la misma flecha en toda la plataforma; cantidades sin ceros de sobra (10, no 10.00).

## 7. Ayuda contextual y divulgación progresiva (pedido de Andrés, 9-dic-2026)

La pantalla muestra lo esencial (datos y acciones); la explicación aparece cuando se pide. Nada se borra: cambia dónde
vive. Tres niveles, de lo más cercano a lo más completo:

| Nivel | Componente | Para qué | Cuándo usarlo |
|---|---|---|---|
| 1. Nota visible | `nota` de los campos (`Campo`) | Algo que cambia según lo elegido y hay que ver sin buscarlo | «Se calcula solo», «Tomado de la ficha del cliente», «La misma de la última vez», «Sin mes: se ven todos» |
| 2. ⓘ con globo | `components/Ayuda.tsx`; `ayuda` de los campos; `descripcion` de `EncabezadoPagina`; junto a títulos de sección | Qué es un campo, una sección o una página | Toda explicación de más de unas pocas palabras |
| 3. Guía del módulo | Botón «Guía» de la barra superior (`app/GuiaModulo.tsx`, textos en `app/guias.ts`) | Cómo se hace lo de todos los días y reglas que conviene saber | Pasos e instrucciones largas; preguntas frecuentes (desplegables) |

Reglas:
- Nada de párrafos fijos de instrucciones bajo los formularios: van al ⓘ o a la guía.
- Los avisos que cambian la decisión (bloqueos, «este proveedor tiene costos por pagar», errores) **siguen visibles**:
  no son ayuda, son información del caso.
- Opcional se dice en la etiqueta («Hora de inicio (opcional)»), no en una ayuda.
- El globo: con mouse se abre al pasar por encima; con toque o teclado, al tocarlo (sirve en el celular); se cierra al
  tocar afuera, con Escape (sin cerrar el panel donde está) o con la ✕; nunca se sale de la pantalla; aparece con una
  animación corta (`motion-safe`). Textos de una o dos frases.
- El botón ⓘ se llama «Ayuda» para lectores de pantalla y su texto sigue en el `aria-describedby` del campo.
- Recorridos paso a paso (tours): no por ahora. Se evaluarán para el primer uso de la plataforma si la guía no basta.
- Cada módulo nuevo agrega su guía en `app/guias.ts` (una prueba exige que todo módulo construido la tenga).