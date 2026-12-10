# Reglas de transformación del ETL

> Estado: **aprobado** (D-36, D-37) e **implementado** (etapa 3, 08-dic-2026), salvo lo que lista el §10. Cada regla tiene un código (R-xx) que queda en `motivos` del
> registro de staging cuando se aplica con alguna duda. Las reglas son funciones puras en `apps/migracion/reglas/`,
> con pruebas unitarias con datos inventados. Los alias reales (nombres de clientes y proveedores) **no** están en el
> código: viven en las tablas `Homologacion` y `Decision`.
>
> Las reglas marcadas **[Andrés]** son fórmulas de dinero, estados o supuestos que debe aprobar Andrés (CLAUDE.md §9).

## 0. Orden de precedencia

1. **Decisión humana vigente** (`Decision` para esa clave natural y campo) — siempre gana.
2. **Regla determinística** (abajo) cuando el resultado es único.
3. Si la regla no da un resultado único → el campo queda vacío, el registro en **REVISAR** o **BLOQUEADO** (si el
   campo es obligatorio en la plataforma) y el motivo explica qué falta. **Nunca se elige al azar ni "el más probable"
   sin marcarlo.**

Todo valor transformado guarda su original en `RegistroStaging.originales`.

## 1. Estructura de hojas (R-S)

| Código | Regla |
|---|---|
| R-S1 | Una fila cuyo texto en A es un mes (`ENERO`…`DICIEMBRE`) abre la sección de ese mes |
| R-S2 | Filas `TOTAL MES`, `TOTAL TODO` o con fórmula de suma sin cliente/concepto → **EXCLUIDO** (`fila_total`); se guardan para V-T (totales) |
| R-S3 | `TOTAL AÑO` termina la hoja; lo que hay debajo → **EXCLUIDO** (`copia_bajo_total_anio`, Q-05) |
| R-S4 | Fila sin cliente ni concepto ni valor → vacía (no genera registro) |
| R-S5 | Un valor en una columna sin encabezado → `datos_fuera_de_columnas` + motivo (no se descarta) |
| R-S6 | Encabezado del perfil no encontrado → la hoja **no se procesa** y el lote falla con el nombre de la columna faltante |

## 2. Dinero y números (R-N)

| Código | Regla |
|---|---|
| R-N1 | Celda numérica → `Decimal` exacto del texto guardado por Excel y luego `quantize(0.01, ROUND_HALF_UP)`. Si el valor traía fracciones de centavo se anota `valor_redondeado` (pasa con netos calculados ×1,04966). No se marca el ruido de la representación decimal de Excel (diferencias ≤ 0,000001, p. ej. `1140340.0000000002`). *Ajuste de la etapa 3: el umbral del diseño ("más de 0,005") nunca se cumplía, porque redondear a centavos cambia el valor a lo sumo 0,005* |
| R-N2 | Número escrito como texto (`4.682.000`, `$ 1.250.000`) → se interpreta con punto de miles y coma decimal **solo** si el patrón es inequívoco; motivo `valor_texto` (Q-22). Si es ambiguo → vacío + `valor_ilegible` |
| R-N3 | Fórmula con error (`#REF!`, `#VALUE!`) → vacío + `formula_con_error` |
| R-N4 | Celda con número donde el resto de la columna tiene fórmula → se usa el número + `formula_reemplazada` (Q-20) |
| R-N5 | Fórmula de suma dentro de una fila de datos (`=SUM(G63:G65)`) → el valor **no** se usa como dato de esa fila: `subtotal_en_fila_de_datos` (Q-21), REVISAR |
| R-N6 | Cero o vacío se distinguen: vacío = "no se sabe"; 0 = "cero escrito" |
| R-N7 | Valores negativos → REVISAR (`valor_negativo`); no hay casos en las hojas fuente |

## 3. Fechas (R-F)

| Código | Regla |
|---|---|
| R-F1 | Celda fecha → fecha. Texto `d/m/aa` o `d/m/aaaa` → día/mes/año (formato de Colombia), año de 2 dígitos = 20aa. Si no se puede leer de una sola manera (`10/0142026`, `6/13/08/2026`) → vacío + `fecha_ilegible` y el texto original. **No se corrige la fecha "probable"**: la corrige una `Decision` |
| R-F2 | Prefijo `P` en fecha de PROV (`P06/03/26`) → fecha + `marca_pagado = True` (D-11) |
| R-F3 | FECHA TRABAJO: `3` → día 3; `3 Y 4`, `3-5`, `3,4` → lista de días (programación de cada día); `5 DIAS`, `DIAS` → sin día exacto (`dias_sin_fecha`), `duracion_dias` = 5 |
| R-F4 | Mes y año del trabajo = sección de la hoja; año = 2026 (D-17). Un día que no existe en ese mes → `fecha_imposible` |
| R-F5 | Señales de revisión (no cambian el dato): fecha futura respecto al corte, año distinto de 2026 en un trabajo de 2026, pago anterior a la radicación, fecha en una columna que no es de fecha |

## 4. Texto, terceros y homologación (R-T)

| Código | Regla |
|---|---|
| R-T0 | Normalización de texto para comparar: mayúsculas, sin tildes (la Ñ se conserva), espacios simples, sin puntuación al inicio y al final. Solo para **comparar**: se guarda el texto original |
| R-T1 | Cada texto normalizado de cliente o proveedor se busca en `Homologacion`. Si no existe se crea una **PROPUESTA** con el destino sugerido (igual a otro texto ya aprobado, alias de la tabla, o nombre nuevo) y la regla que la sugirió. **Solo las APROBADAS se cargan**; un registro cuyo tercero no está aprobado queda BLOQUEADO (`tercero_sin_homologar`) |
| R-T2 | Celda con cliente y referencia (`X (Y)`, `X/Y`, `X(Y)`): se proponen las dos partes; **cuál es el cliente y cuál la referencia lo decide la homologación** (hay casos invertidos: razón social y marca) |
| R-T3 | Dos textos distintos nunca se unen por similitud sin aprobación. Dos textos iguales en libros distintos (ZËO/JB) también requieren aprobación (una sola por texto) |
| R-T4 | Un tercero que aparece como cliente y como proveedor se crea en las dos tablas, sin unir (decisión vigente) |
| R-T5 | Al aprobar, si ya existe un `Cliente`/`Proveedor` con ese nombre en la plataforma, la homologación apunta a él (`destino_id`) y no se crea otro; si existe con otro nombre, la persona elige |

## 5. Documentos de cobro (R-D)

| Código | Regla |
|---|---|
| R-D1 | Normalización: quitar espacios (`ZEO 96` → `ZEO96`), `O` por `0` en la parte numérica (`CC OO1` → `CC001`), ceros a la izquierda a 3 dígitos en cuentas de cobro. Prefijos irregulares (`ZO94`, `C003`, `CC07`) → propuesta + `prefijo_irregular` (REVISAR) |
| R-D2 | Tipo: `ZEO…` → FACTURA; `CC…` → CUENTA_COBRO |
| R-D3 | Empresa: factura → ZËO; cuenta de cobro → **JB**, aunque esté en el libro de ZËO (D-15). Esa fila de ZËO queda como control (D-13) |
| R-D4 | Varias en una celda (`ZEO89,90,91,92`, `ZEO143-144`) → lista expandida con el prefijo del primero |
| R-D5 | Un documento en varias filas de trabajos (D-26) → un documento con reparto: principal = primera fila; valor de cada proyecto = su neto |
| R-D6 | Anuladas: las que CONTROL IVA marca como anuladas → `ANULADO`, en el proyecto del documento que las reemplaza (B-7) |
| R-D7 | IVA y total: los calcula `registrar_documento` (ZËO 19 %, JB 0). Diferencia con el Excel → V-D2 (informativa). Cuenta de cobro con IVA en el Excel → se carga sin IVA (D-15) + `cuenta_de_cobro_con_iva_en_excel` |
| R-D8 **[Andrés, D-38]** | **La factura de la DIAN manda.** Si hay decisiones `subtotal_dian`, `iva_dian` o `total_dian` (de la factura electrónica, P-54) y alguno no coincide al centavo con lo calculado → BLOQUEADO (`difiere_de_factura_dian`): la plataforma no puede guardar un IVA distinto del que calcula sin cambiar la fórmula. Las facturas del saldo inicial (D-34) exigen esos valores → sin ellos BLOQUEADO (`sin_valores_dian`) |

## 6. Recaudos y pagos (R-P, R-G)

| Código | Regla |
|---|---|
| R-P1 | **ZËO**: el dinero recibido sale de INGRESOS MES (es la hoja que cuadra con BALANCE). V RECIBIDO de 2026 GENERAL solo valida (V-R1). **JB**: sale de 2026 GENERAL (no hay otra hoja) |
| R-P2 | Un ingreso para varios documentos: se reparte en el orden de la celda hasta el saldo de cada uno **solo si** Σ(totales − retenciones de R-P3) = valor recibido exacto. Si no, BLOQUEADO (`reparto_de_pago_no_cuadra`) para decisión |
| R-P3 **[Andrés]** | Retenciones implícitas = total del documento − recibido. Se registran como retenciones **solo** si coinciden al peso (±1) con una combinación de las tarifas vigentes de `ParametroTributario` sobre el neto: RTE FTE 4 % + RTE ICA 0,966 %, solo ICA, o ninguna. Si no coinciden → se aplica **solo el dinero**, el documento queda con saldo y el registro en REVISAR (`diferencia_no_explicada`). *Reemplaza el supuesto del importador v1 ("hasta 11 % del neto = retenciones"), que inventaba retenciones* |
| R-P4 | Fecha de pago sin valor recibido → **no se crea recaudo** (`fecha_pago_sin_valor`, P-39). Valor sin fecha → BLOQUEADO (`recaudo_sin_fecha`) |
| R-P5 | Recibido mayor que el saldo (Q-13) → BLOQUEADO (`recibido_mayor_que_saldo`) |
| R-P6 | Ingreso sin documento: si hay **un único** documento abierto del mismo cliente con el mismo total o recibido esperado → propuesta REVISAR (`documento_propuesto_por_valor`); si no, BLOQUEADO |
| R-P7 | Ingreso que no es de un cliente (préstamo, aporte, traslado) → TESORERIA, SIN_DESTINO (A-07). El valor escrito solo en una nota se extrae como propuesta REVISAR (`valor_en_nota`) |
| R-G1 | Fecha de pago en PROV (con o sin `P`) = el Excel lo da por pagado (D-11), pero **un pago a proveedor solo se crea con un egreso que lo pruebe** (R-G2) |
| R-G2 **[Andrés]** | Conciliación: grupos de PROV por (proveedor homologado, fecha de pago) contra egresos del mismo proveedor; cuadre si egreso = Σ costos (exacto), = Σ − ICA 0,966 %, o = Σ − (FTE 4 % o 6 %) − ICA, al peso. *D-39: la fuente se toma de las tarifas a proveedores de `ParametroTributario`, `RF_SERV_D` (declarante, 4 %) y `RF_SERV_ND` (no declarante, 6 %), vigentes en la fecha del egreso; no de `RTE_FTE`, que es lo que los clientes le retienen a ZËO. Con 6 % el pago queda REVISAR (`retencion_no_declarante`); si cuadra con las dos tarifas, SIN_DESTINO (`egreso_con_varios_cuadres`). La tarifa usada queda en `tarifa_fte` y en las notas del pago. Lo retenido se concilia con el formulario 350 (C-16).* Una sola coincidencia → `PagoProveedor` con aplicaciones y retenciones (B-4). Bloques de PROV 222–447 que cuadran con un egreso → mismo tratamiento sobre los costos del bloque (Q-06) |
| R-G3 | Costo con fecha de pago y sin egreso que cuadre → se carga **sin pago** + MarcaRevision `pagado_segun_excel_sin_egreso` (B-9) |
| R-G4 | Egreso a proveedor sin costos que cuadren (Q-37) → SIN_DESTINO hasta el módulo de egresos |

## 7. Categorías, cuentas, estados (R-K, R-C, R-E)

| Código | Regla |
|---|---|
| R-K1 | Categorías del concepto por palabras (TRANSP, ASIST, EQ, POST, FOTO, VIDEO…) → códigos de `CategoriaConcepto`. Sin categoría reconocida → `categoria_no_reconocida` |
| R-K2 | Columnas de desglose → una fila por categoría con valor > 0. Desglose que suma 2× el neto o corrido de columna (Q-17) → se carga el **neto**; desglose en REVISAR |
| R-C1 | Banco: `BC`, `B/C`, `BAN/COLOMBIA`, `BANCOLOMBIA`, `DEBITO` → `BC`; `RAPPI`, `RAPPY` → `RAPPI` (D-14). Una fecha en la columna de cuenta → `fecha_en_columna_cuenta` y cuenta vacía |
| R-E1 **[Andrés]** | Estado del proyecto importado: REALIZADO si su último día (o, sin día, el fin de su mes) es anterior a la fecha de corte; PROGRAMADO si es posterior. Ninguno se importa como CANCELADO sin decisión |
| R-L1 | Costo → trabajo: candidatos del mismo mes; puntaje = mismo día (2) + mismo cliente homologado (2) + palabras en común (hasta 2). Un único mejor con puntaje ≥ 4 → enlace; si además es 6 → VALIDO, si no → REVISAR. Empate → AMBIGUO (proyecto vacío + marca). Ninguno → SIN_TRABAJO |

## 8. Duplicados (R-U)

| Código | Regla |
|---|---|
| R-U1 | Un documento que aparece en varias hojas es **un** registro; sus filas de origen quedan todas enlazadas |
| R-U2 | Trabajo en ZËO y en JB (mismo cliente homologado, día, valor y documento) → propuesta de duplicado; se aplica D-13 y queda REVISAR hasta P-35 |
| R-U3 | Dentro de una hoja, dos filas idénticas en todas las columnas de negocio → REVISAR (`fila_repetida`); no se excluye sola |
| R-U4 | Renglones de los bloques de PROV 222–447 no crean costos nuevos (Q-06) |
| R-U5 | Recarga: un registro cuya clave natural ya tiene `VinculoCarga` no se vuelve a crear (idempotencia) |

## 9. Lo que el ETL nunca hace solo

- Unir dos clientes o proveedores (R-T3).
- Corregir una fecha ilegible a la "probable" (R-F1).
- Inventar retenciones, pagos, fechas de emisión, cuentas o valores (R-P3, R-P4, R-G1, B-6).
- Excluir una fila que no sea total, copia o vacía sin una `Decision`.
- Sobrescribir un registro ya cargado o editado en la plataforma (ver `ETL_ARCHITECTURE.md` §6).
- Tomar como dato un total del Excel.

## 10. Estado de la implementación (etapa 3)

Reglas del diseño que **no** están construidas o lo están en parte. Ninguna inventa datos: en todos los casos el
registro queda con un motivo o bloqueado, nunca cargado con un valor supuesto.

| Regla | Estado | Qué pasa hoy |
|---|---|---|
| R-N4 `formula_reemplazada` | No implementada | Se usa el valor de la celda sin la señal. Se verá en el piloto si hace falta |
| R-F5 | En parte: `fecha_pago_anterior_a_emision` (V-R4) | Fecha futura y año distinto de 2026 no se señalan todavía |
| R-P7 ingresos que no son de un cliente | En parte | Quedan BLOQUEADOS con `ingreso_sin_documento`; con la decisión `sin_destino` pasan a SIN_DESTINO (tesorería, etapa 10). `valor_en_nota` no está |
| R-U2 trabajo en ZËO y en JB | En parte | Lo cubre D-13 (`control_de_trabajo_jb`); la propuesta general de duplicado no está |
| R-U3 `fila_repetida` | No implementada | Dos filas idénticas se cargan como dos registros. Revisar en el piloto |
| R-G2 con FTE 6 % | ✅ Implementado (D-39) | Tarifas `RF_SERV_D` / `RF_SERV_ND`; vigencias exactas y bases por confirmar con la contadora (P-80) |
| Saldo inicial 2025 | ✅ Tarifas de 2025 cargadas (D-38) | Las facturas esperan la fecha y los valores de la DIAN (P-54): BLOQUEADAS con `sin_fecha_emision` o `sin_valores_dian` hasta tenerlos |

Las pruebas de cada regla implementada están en `backend/apps/migracion/tests/` (libros sintéticos; el docstring de
`libros.py` dice qué fila prueba qué regla).
