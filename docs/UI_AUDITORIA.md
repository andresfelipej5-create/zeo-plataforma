# Auditoría UI/UX y propuesta de rediseño (9-dic-2026)

Revisión del frontend (`frontend/src`, 13 módulos, 17 componentes base) frente a `docs/UX_UI.md`. Se hizo leyendo el
código de cada pantalla y componente. Falta revisar en el navegador a 360, 768 y 1440 px: eso queda para la etapa 4,
control de calidad.

**Punto de partida.** La base es buena: hay tokens de color, componentes compartidos (`Boton`, `Campo*`, `Tabla`,
`PanelLateral`, `Dialogo`), textos que «le hablan» a la usuaria, iconos propios de un solo estilo y animaciones con
`motion-safe`. El problema no es de estructura. La pantalla se ve como una plantilla administrativa sobria y cada
módulo resolvió por su cuenta los patrones que el sistema no ofrecía (pestañas, mensajes, filtros).

## 1. Diagnóstico

### 1.1 Sistema visual (global)

| # | Hallazgo | Impacto |
|---|---|---|
| V-1 | Solo hay 10 tokens de color. No hay escalas de grises, de radios, de sombras ni de movimiento, así que cada componente elige `rounded-lg`, `rounded-xl` o `rounded-2xl` y `shadow-sm` o `shadow-xl` según el caso. | La profundidad y las esquinas no son coherentes entre pantallas. |
| V-2 | `text-white` y `bg-white` sueltos (unas 20 veces) en lugar de un token «sobre marca». | Se rompe la regla de `UX_UI.md` §3 y será difícil cambiar la marca (P-16). |
| V-3 | La tipografía declara «Inter» pero no la carga: en Windows cae a Segoe UI y en Mac a SF. | La letra cambia según el equipo y no hay escala tipográfica definida (títulos de 2xl y 3xl mezclados). |
| V-4 | Las tarjetas de indicadores llevan una franja de color a la izquierda (`border-l-4`). | Es el rasgo más «plantilla de administración»; además le quita protagonismo a la cifra. |
| V-5 | El negro de marca (`#111`) se usa a la vez como botón principal, ítem activo del menú, pestaña activa y avatar. | Todo compite con todo y la acción principal no destaca. |

### 1.2 Navegación

| # | Hallazgo | Impacto |
|---|---|---|
| N-1 | En el celular el menú lateral sigue ocupando 72 px, solo con iconos, y no hay menú desplegable. | Se pierde casi un 20 % del ancho a 360 px y los iconos solos no dicen a dónde llevan. |
| N-2 | La barra superior no dice en qué módulo está la usuaria. En las fichas, el regreso es un texto «← Volver». | Falta orientación («¿dónde estoy?»); sin migas de pan. |
| N-3 | «Egresos» usa el mismo icono que «Costos». La barra superior junta la empresa, la campana, el avatar y «Salir» sin separación clara. | Hay iconos ambiguos y la barra superior se ve recargada. |
| N-4 | La búsqueda global está en los principios de diseño (§2.6), pero no está construida. | Para encontrar una factura hay que saber en qué módulo está. |

### 1.3 Componentes

| # | Componente | Hallazgo |
|---|---|---|
| C-1 | Pestañas y filtros rápidos | Hay **cinco implementaciones distintas** (Cartera, historial de Cartera, Proyectos, Cotizaciones, Egresos), con alturas de 10 y 11, activo en `marca` o en `acento`, y unas con `role="tab"` y otras con `aria-pressed`. |
| C-2 | Mensajes de «Listo» | **21 archivos** guardan un `aviso` en su estado y lo pintan arriba de la página. Si la usuaria está abajo no lo ve, no se va solo y cada pantalla lo maneja distinto. Falta un sistema de notificaciones (toasts). |
| C-3 | Cargando | Todo dice «Cargando…» en texto. No hay esqueletos y las tablas saltan de tamaño al llegar los datos. |
| C-4 | `Boton` | `cargando` siempre dice «Guardando…», aunque la acción sea leer, enviar o anular (corregido en «Cargar el .zip»). No tiene ranura para icono ni tamaños. |
| C-5 | `PanelLateral` / `Dialogo` | Entran deslizándose hacia arriba y no desde la derecha, y se cierran sin animación. **El foco no queda atrapado**: con Tab se sale del panel hacia la página de atrás. Además, la página de fondo sigue haciendo scroll. |
| C-6 | `Tabla` | El orden se indica con flechas de texto (↑ ↓), el encabezado no queda fijo y el estado vacío es una frase gris. En el celular es una tabla con scroll horizontal; debería mostrarse como tarjetas. |
| C-7 | Formularios | Están bien resueltos (etiqueta, ayuda, error accesible). Falta un estado de foco más visible y coherente, y agrupar campos con títulos en los paneles largos. |
| C-8 | Inicio de sesión | No usa `CampoTexto` ni `Boton`: repite estilos a mano. |
| C-9 | Iconografía | El set propio es coherente (trazo de 1,8, estilo de línea), pero se completa con caracteres de texto: → ← ↑ ↓ × ✓ y el emoji 👋 del saludo. |

### 1.4 Experiencia de uso

- **Fortalezas que hay que conservar.** Las frases completas en «usted», confirmar antes de lo irreversible, los
  paneles que no sacan de la página, el botón «Escuchar», los filtros en la dirección y las cifras con su operación
  visible.
- **Oportunidades:**
  1. Una sola acción principal visible por pantalla, siempre arriba a la derecha.
  2. Mensajes de éxito que no desplacen la pantalla (toasts) y que ofrezcan «Ver» o «Deshacer» cuando aplique.
  3. Estados vacíos con ilustración de icono, una frase y el botón del siguiente paso.
  4. Filtros en una sola barra, con la misma estructura en todos los módulos.
  5. En el celular: menú desplegable, tablas como tarjetas y botones al ancho completo.

## 2. Propuesta de diseño

### 2.1 Dirección visual: «estudio fotográfico»

ZËO es un estudio de fotografía publicitaria. La interfaz debe sentirse como una **mesa de luz ordenada**: fondo neutro
y cálido, superficies blancas con profundidad muy suave, tipografía protagonista, negro de marca reservado para la
identidad y un solo color de acción. Del producto de referencia se toman **principios, no apariencia**:

- de Linear, la precisión y las microinteracciones;
- de Stripe, la claridad en el dinero;
- de Notion, la calma;
- de Vercel, el contraste tipográfico.

### 2.2 Tokens (en `index.css`, `@theme`)

- **Neutros**: escala cálida de 0 a 900 (fondo `#F6F5F2`, superficie `#FFFFFF`, sutil `#FAFAF8`, bordes `#E7E5E0` y
  `#D9D6CF`, tinta `#18181B`, tinta suave `#5C5C66`, que pasa AA sobre el fondo). Los nombres actuales (`fondo`,
  `tinta`…) **se conservan** como alias, para no reescribir las 60 pantallas.
- **Marca**: `marca` (#18181B) y `sobre-marca` (#FFFFFF). La marca queda para el logo, el avatar y el ítem activo del
  menú. **La acción principal pasa a `acento`**, un azul índigo `#3B5BDB` con su hover, que ya no compite con el negro.
- **Estados**: éxito, alerta y peligro con tres pasos cada uno (fondo, borde, texto), con contraste AA. Siempre van
  con icono y texto, nunca solo color.
- **Radios**: `sm` 6, `md` 10, `lg` 14, `xl` 20. **Sombras**: `borde` (línea de 1 px), `1` (tarjeta), `2` (menú
  desplegable), `3` (panel o diálogo).
- **Movimiento**: duraciones de 120, 200 y 320 ms, con la curva de salida `cubic-bezier(.2,.8,.2,1)`. Todo con
  `motion-safe:` y un `@media (prefers-reduced-motion)` global de respaldo.

### 2.3 Tipografía

Se usa la **fuente del sistema** (Segoe UI Variable en Windows 11, SF Pro en Mac e iPhone, Roboto en Android). No
pesa nada, no necesita un servicio externo y es la más legible en cada equipo. Escala:

| Uso | Tamaño |
|---|---|
| Título de página | 28/34, semibold, tracking −0,02em |
| Sección | 20/28 |
| Subsección | 16/24, semibold |
| Texto | 16/24 (sin cambio: la usuaria lo necesita) |
| Pequeño | 14/20 |
| Cifras | `tabular-nums` |

### 2.4 Iconografía

Un solo estilo de línea de 24 px, con trazo de 1,75 y puntas redondeadas. Hay dos caminos:

- **A. Lucide** (`lucide-react`). Es una biblioteca de iconos con más de 1.500 iconos, mantenida, que solo agrega al
  paquete los que se usan (*tree-shaking*). Es una **dependencia nueva**, y eso lo decide Andrés según CLAUDE.md §9.
- **B. Ampliar el set propio** (`Icono.tsx`), dibujado con la misma geometría de Lucide. No agrega dependencias, pero
  cada icono nuevo se dibuja a mano.

En los dos casos se eliminan las flechas de texto y los emojis, y los iconos sin texto llevan una ayuda emergente
(*tooltip*).

### 2.5 Componentes a crear o rediseñar

| Componente | Qué cambia |
|---|---|
| `Boton` | Variantes `principal` (acento), `secundario`, `fantasma`, `peligro` y `enlace`; tamaños `md` (44 px) y `sm` (36 px, solo en barras densas); ranura `icono`; estado de carga con un indicador giratorio y el texto que corresponda a la acción. |
| `Pestanas` (nuevo) | Reemplaza las cinco implementaciones. Variante «subrayado» para cambiar de vista y «pastilla» para filtros con conteo. Indicador animado. Accesible (`tablist` con flechas del teclado). |
| `Notificaciones` (nuevo) | Toasts abajo a la derecha (arriba en el celular), con `aria-live`. Se van solos a los 5 s, con pausa al pasar el mouse y acción opcional. `useNotificar()` reemplaza el `setAviso` de cada pantalla. |
| `Esqueleto` (nuevo) | Bloques que «respiran» (*shimmer*) para tablas, tarjetas y fichas. |
| `EstadoVacio` (nuevo) | Icono, título, frase y acción. |
| `Tabla` | Encabezado fijo, iconos de orden, fila con hover y foco, esqueleto al cargar, estado vacío y modo tarjetas en el celular. |
| `Tarjeta` (indicador) | Sin franja lateral. Etiqueta, cifra grande, detalle y un icono de estado. Si se puede tocar, se eleva al pasar el mouse. |
| `PanelLateral` / `Dialogo` | Entrada y salida animadas (desde la derecha / con escala), foco atrapado, scroll de fondo bloqueado y fondo con desenfoque. Pie fijo para los botones. |
| `AppLayout` | Menú desplegable con fondo en el celular. En escritorio, los módulos agrupados (Día a día · Ventas · Dinero · Terceros). La barra superior con migas de pan y título del módulo, el selector de empresa y un menú de usuario. |
| `Aviso` | Con icono de estado y título opcional. |
| `LoginPage` | Usa los componentes base y tiene una presentación de marca más cuidada. |

### 2.6 Animaciones y microinteracciones

- **Al entrar a un módulo**: fundido con desplazamiento de 4 px en 200 ms. Nunca bloquea la interacción.
- **Paneles y diálogos**: entran y salen en 320 ms, con el fondo en fundido.
- **Botones, tarjetas y filas**: cambio de color y elevación en 120 ms, y un `active:scale-[.98]` en los botones.
- **Indicador de pestaña y del ítem activo del menú**: se desliza en 200 ms.
- **Al guardar**: un toast con una marca de verificación que se dibuja (*check*).
- **Cifras del tablero**: aparecen con fundido. No cuentan hacia arriba, porque distrae y retrasa la lectura.
- **Respeto a la configuración del sistema**: todo se apaga con `prefers-reduced-motion`.

## 3. Plan de implementación (por etapas, verificable)

| Fase | Alcance | Riesgo | Estado |
|---|---|---|---|
| **F1. Fundamentos** | Tokens, tipografía, `Boton`, `Aviso`, `Insignia`, `Tarjeta`, `Campo*`, foco visible, inicio de sesión | Bajo: cambia la apariencia y no la lógica | ✅ |
| **F2. Estructura** | `AppLayout` (menú del celular, grupos, migas de pan, menú de usuario), `PanelLateral` y `Dialogo` (animación y foco atrapado) | Medio: cambia la navegación del celular | ✅ |
| **F3. Patrones** | `Pestanas` (y migrar las cinco), `Notificaciones` (y migrar los 21 avisos), `Esqueleto`, `EstadoVacio`, `Tabla` | Medio: muchas pantallas tocadas | ✅ |
| **F4. Módulos** | Inicio, Cartera, Facturación, Cotizaciones, Proyectos, Calendario, Egresos, Terceros | Bajo por módulo | ✅ |
| **F5. Calidad** | Revisión en el navegador a 360, 768 y 1440 px, teclado, lector de pantalla, reducir movimiento, `check.ps1` | — | 🔶 `check.ps1` en verde; falta la revisión en el navegador |

**Reglas que no cambian:**

- No se tocan la lógica, las rutas, la API ni la base de datos.
- Las pruebas existentes deben seguir pasando. Buscan por etiqueta y por texto, así que los textos visibles se
  conservan o se ajustan junto con su prueba.

**No incluido.** Queda fuera el modo oscuro: la usuaria trabaja de día y agrega mantenimiento. Se puede sumar después
sobre los mismos tokens.
