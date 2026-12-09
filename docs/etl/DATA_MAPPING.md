# Mapeo de datos: Excel → staging → plataforma

> Estado: **diseño para aprobación** (07-dic-2026). Columna por columna de cada hoja que se usa. Las reglas citadas
> (R-xx) están en `ETL_TRANSFORMATION_RULES.md`; las validaciones (V-xx) en `DATA_VALIDATION.md`; las brechas (B-x) en
> `DATA_MODEL_REVIEW.md`. Las letras de columna son las de los archivos del 06-dic-2026: en la implementación cada
> perfil **ubica el encabezado por su texto** y falla si no lo encuentra (las letras de abajo son la referencia).

Códigos de archivo: **CG_ZEO** = `CONTROL GENERAL  ZËO (persona juridica) 2026.xlsx`, **CG_JB** =
`CONTROL GENERAL JB (persona natural) 2026.xlsx`.

## 1. Inventario de hojas y su papel

| Archivo | Hoja | Papel | Entidades que produce |
|---|---|---|---|
| CG_ZEO | 2026 GENERAL (filas 3–137) | **Fuente** | PROYECTO, DESGLOSE, PROGRAMACION, DOCUMENTO (parte), CLIENTE (propuesta) |
| CG_ZEO | 2026 GENERAL (138: TOTAL AÑO; 144–148 copia vieja) | Excluida | — (EXCLUIDO, Q-05) |
| CG_ZEO | INGRESOS MES | **Fuente del dinero recibido** de ZËO | RECAUDO, DOCUMENTO 2025 (saldo inicial) |
| CG_ZEO | PROV (3–221) | **Fuente** | COSTO, PROVEEDOR (propuesta) |
| CG_ZEO | PROV (222–447, bloques por proveedor) | Validación | Conciliación de pagos (Q-06) |
| CG_ZEO | EGRESOS MES (2–218) | **Fuente** | PAGO_PROVEEDOR (si cuadra con costos), EGRESO (SIN_DESTINO hasta la etapa 10) |
| CG_ZEO | GASTOS FIJOS MES | Fuente (sin destino aún) | GASTO_FIJO (SIN_DESTINO) |
| CG_ZEO | CONTROL IVA | Validación + fuente de anuladas | DOCUMENTO anulado (ZEO116, ZEO155) |
| CG_ZEO | CARTERA, BALANCE | Validación | — |
| CG_ZEO | SERVICIOS, VALORESB.DATOS | Fuente (sin destino aún) | TARIFA (SIN_DESTINO) |
| CG_ZEO | INVENTARIO ZËO | Fuente (sin destino aún) | INVENTARIO (SIN_DESTINO) |
| CG_JB | 2026 GENERAL (3–113) | **Fuente** (también del recibido de JB: no hay INGRESOS) | PROYECTO, DESGLOSE, PROGRAMACION, DOCUMENTO, RECAUDO, CLIENTE |
| CG_JB | CARTERA | Validación | — |
| Ejemplo Cotizacion.xlsx | OP1, INVENTARIO | No se migra (es el formato) | — |
| Proveedores.xlsx | — | **No se abre** (D-35) | — |

Todas las hojas, incluidas las excluidas, se guardan en la capa cruda.

## 2. 2026 GENERAL (CG_ZEO y CG_JB) → Proyecto y Documento

Estructura: filas de título de mes (`ENERO`…) abren una sección; filas `TOTAL MES` la cierran; `TOTAL AÑO` termina la hoja.

| ZËO | JB | Encabezado | Staging (`PROYECTO.datos`) | Plataforma | Regla |
|---|---|---|---|---|---|
| A | A | FECHA TRABAJO | `fecha_inicio`, `dias`, `duracion_dias`, original | `Proyecto.fecha_inicio`, `fecha_fin`, `dias_texto_origen`; `Programacion` por día | R-F3, R-F4 |
| (título de sección) | ídem | ENERO…DICIEMBRE | `anio`, `mes` | `Proyecto.anio`, `mes` | R-F4 |
| B | B | CLIENTE/REFERENCIA | `cliente_texto`, `referencia` | `Proyecto.cliente` (vía Homologacion aprobada), `referencia` | R-T1, R-T2 |
| C | C | CONCEPTO | `concepto_original`, `categorias` | `Proyecto.descripcion` (texto original) | R-K1 |
| D | D | VT NETO | `valor_neto` | `Proyecto.valor_neto` | R-N1; V-P3 (neto vs desglose) |
| E | E | No FAC / No CC | `documentos` (lista normalizada) | `DocumentoCobro.numero`, `tipo` | R-D1–R-D4 |
| F | — | V FAC | `valor_factura` | **No se carga**: el total lo calcula el servicio; se compara (V-D2) | — |
| G | F | V RECIBIDO | `valor_recibido` | ZËO: solo validación (el recibido sale de INGRESOS MES). JB: `Recaudo` | R-P1–R-P4 |
| H | — | IVA | `iva_excel` | No se carga; se compara con el calculado (V-D2) | — |
| I | — | ING PAGO (cuenta) | `cuenta` | Solo validación en ZËO | R-C1 |
| J | G | FECHA RAD | `fecha_radicacion` | `DocumentoCobro.fecha_emision` | R-F1; B-6 si falta |
| K | H | FECHA PAG | `fecha_pago` | ZËO: validación; JB: `Recaudo.fecha` | R-F1 |
| L–Q | I–N | TRANSP, ASIST, EQPO, POST PRO, FOTOS, VIDEO | `desglose` {categoría: valor} | `ProyectoDesglose` (una fila por categoría con valor > 0) | R-N1, R-K2 |
| R | O | NOTAS | `notas` | `Proyecto.notas` | Texto tal cual |
| S… | P… | (sin encabezado) | `datos_fuera_de_columnas` | `Proyecto.notas` con prefijo "[Excel col X]" | V-G3 |

**Proyecto** — clave natural `CG_ZEO|2026 GENERAL|<fila>`. `empresa` = la del libro, salvo D-13 (fila de ZËO con
cuenta de cobro de un trabajo que está en JB → EXCLUIDO como proyecto de ZËO; sus costos se enlazan al de JB).
`estado` = REALIZADO si la fecha es anterior al corte, PROGRAMADO si es posterior (R-E1). `cotizacion` = NULL.

**Documento** — se construye uniendo todas las filas (de todas las hojas) con el mismo `(empresa, tipo, número)`.
Clave natural `DOC|<empresa>|<tipo>|<número>` (para cuentas de cobro repetidas se agrega `|<archivo>|<fila>`, B-2).

| Campo | Fuente | Regla |
|---|---|---|
| `empresa` | Libro; cuenta de cobro en libro de ZËO → JB (D-15) | R-D3 |
| `tipo` | Prefijo `ZEO` → FACTURA; `CC` → CUENTA_COBRO | R-D2 |
| `proyecto` + `reparto` | Fila(s) de 2026 GENERAL con ese número; varias filas → reparto con el neto de cada una (D-26) | R-D5 |
| `subtotal` | Σ neto de las filas del documento | V-D1 |
| `valor_iva`, `total` | Calculados por `registrar_documento` según la empresa | V-D2 compara con el Excel |
| `fecha_emision` | FECHA RAD | Si falta → BLOQUEADO (B-6) |
| `dias_pago` | Plazo del cliente o 30 (D-18) | — |
| `estado` | EMITIDO; ANULADO si viene de CONTROL IVA como anulada | R-D6 |
| `notas` | "Importado de …" + filas de origen | — |

## 3. INGRESOS MES (CG_ZEO) → Recaudo

Mismas columnas que 2026 GENERAL de ZËO (A–S). Una fila = un ingreso al banco.

| Col. | Encabezado | Plataforma | Regla |
|---|---|---|---|
| (sección) | mes | — | Valida la fecha |
| B | CLIENTE | `Recaudo.cliente` (por el documento; el texto valida) | R-T1, V-R2 |
| E | No FAC | `RecaudoAplicacion.documento` (uno o varios: `ZEO89,90,91,92`) | R-D1, R-P2 |
| G | V RECIBIDO | `Recaudo.valor_recibido`, `RecaudoAplicacion.valor_aplicado` | R-N1, R-P1 |
| F − G | (diferencia) | `retencion_fuente`, `retencion_ica` **solo** si cuadran al peso con las tarifas | R-P3 |
| I | ING PAGO | `Recaudo.cuenta` | R-C1; falta → B-3 |
| K | FECHA PAG | `Recaudo.fecha` | R-F1; falta → BLOQUEADO |
| R | NOTAS | `Recaudo.notas` | — |

Clave natural `CG_ZEO|INGRESOS MES|<fila>`. Facturas de 2025 (solo en INGRESOS): crean un DOCUMENTO en el proyecto
"Saldo inicial 2025" del cliente (D-34). Ingresos que no son de clientes (préstamo, Q-36) → TESORERIA (SIN_DESTINO).

**JB**: el recaudo sale de 2026 GENERAL de JB (F V RECIBIDO, H FECHA PAG), clave `CG_JB|2026 GENERAL|<fila>`, sin cuenta (B-3).

## 4. PROV (CG_ZEO, filas 3–221) → Costo

| Col. | Encabezado | Staging | Plataforma | Regla |
|---|---|---|---|---|
| (sección) | mes | `mes` | — | R-F4 |
| A | FECHA TRABAJO | `fecha_inicio`, `dias` | `CostoProyecto.fecha` | R-F3 |
| B | CLIENTE/REFERENCIA | `cliente_referencia` | Enlace al proyecto | R-L1 |
| C | CONCEPTO | `categorias` | `CostoProyecto.categoria`, `descripcion` | R-K1 |
| D | PROVEEDOR | `proveedor_texto` | `CostoProyecto.proveedor` (Homologacion aprobada) | R-T1 |
| E | VALOR | `valor` | `CostoProyecto.valor` (una fila por categoría si hay desglose) | R-N1 |
| F | No CC/FAC | `documento_proveedor` | `CostoProyecto.numero_documento` | R-D1 |
| G | FECHA PAGO | `fecha_pago`, `marca_p` | Solo para conciliar con EGRESOS (no crea pago) | R-F2, R-G1 |
| H–M | desglose | `desglose` | Varias filas de `CostoProyecto` | R-K2 |
| N | NOTAS | `notas` | `CostoProyecto.notas` | — |

Clave natural `CG_ZEO|PROV|<fila>[|<categoría>]`. `proyecto`: enlace ÚNICO → ese proyecto (de ZËO o de JB); AMBIGUO o
SIN_TRABAJO → `NULL` + MarcaRevision (el modelo lo permite). `empresa` = ZËO (quien paga, B-5). Valor 0 → no se crea
(lista para Johan). Equipo propio → REVISAR, no se carga (A-10).

## 5. EGRESOS MES (CG_ZEO) → Pago a proveedor / Egreso

| Col. | Encabezado | Plataforma (fase 8) | Fase 9 (A-09) |
|---|---|---|---|
| A | día (+ sección de mes) | `PagoProveedor.fecha` | `Egreso.fecha` |
| B | CONCEPTO | `PagoProveedor.notas` | `Egreso.concepto` |
| C | TERCERO | `PagoProveedor.proveedor` | `Egreso.tercero` |
| D | VALOR | `PagoProveedor.valor` = Σ aplicaciones + retenciones | `Egreso.valor` |
| E | MEDIO DE PAGO | `PagoProveedor.cuenta` | `Egreso.cuenta` |
| F | NOTAS | `notas` | `notas` |

Solo los egresos de categoría proveedor que **cuadran** con un grupo de costos de PROV (mismo proveedor, regla de
cuadre exacta, R-G2) se cargan como `PagoProveedor` + aplicaciones (+ retenciones, B-4). El resto queda SIN_DESTINO
hasta el módulo de egresos. Clave natural `CG_ZEO|EGRESOS MES|<fila>`.

## 6. Otras hojas (sin destino todavía)

| Hoja | Staging | Destino futuro |
|---|---|---|
| GASTOS FIJOS MES | GASTO_FIJO (concepto × mes, formato largo; clave `…|<fila>|<columna>`) | `GastoFijo` (A-09) |
| INVENTARIO ZËO | INVENTARIO (descripción, marca, modelo, valor, cantidad, estado, serial) y compras planeadas | Inventario (A-12) |
| SERVICIOS, VALORESB.DATOS | TARIFA (lista, línea, servicio, referencia, valor, valor proveedor) | Catálogo de tarifas (A-12) |

## 7. Catálogos y maestros

| Maestro | Cómo se obtiene | Plataforma |
|---|---|---|
| Empresas | Ya existen (ZËO, JB) | `Empresa` por código |
| Categorías | Columnas de desglose + palabras del concepto | `CategoriaConcepto` existentes por código (R-K) |
| Cuentas | Textos de banco → BC, RAPPI (D-14) | `CuentaBancaria` existentes |
| Clientes | Textos de CLIENTE/REFERENCIA de todas las hojas fuente | `Cliente` desde Homologacion **APROBADA** (clave `TERCERO|CLIENTE|<id>`) |
| Proveedores | Textos de PROVEEDOR (PROV) y TERCERO (EGRESOS) | `Proveedor` (solo nombre, D-35) desde Homologacion **APROBADA** |
| Proyecto "Saldo inicial 2025" | Uno por cliente con facturas de 2025 | `Proyecto` técnico REALIZADO, mes 12/2025, valor = Σ de esas facturas (D-34) |

## 8. Relaciones que se reconstruyen

| Relación | Cómo se enlaza | Si no se puede |
|---|---|---|
| Trabajo → Cliente | Homologación aprobada del texto | BLOQUEADO (sin cliente no hay proyecto) |
| Documento → Trabajo(s) | Mismo número en la fila del trabajo | Documento sin trabajo: 2025 → saldo inicial; otro → BLOQUEADO |
| Recaudo → Documento(s) | Número(s) en la fila de INGRESOS | Sin número: se busca por cliente + valor; si hay **una** coincidencia exacta → propuesta (REVISAR); si no → BLOQUEADO |
| Costo → Trabajo | Mes + día + cliente/referencia (puntaje, R-L1) | AMBIGUO/SIN_TRABAJO → proyecto NULL + marca |
| Pago → Costos | Grupo (proveedor, fecha de pago) de PROV que cuadra con un egreso | Sin cuadre → egreso SIN_DESTINO; costo con marca B-9 |
| Anulada → Reemplazo | CONTROL IVA | Nota en `notas` si no se aprueba B-7 |
| Fila ZËO ↔ fila JB (D-13) | Cliente + día + valor + documento | Propuesta REVISAR; la confirma P-35 |
