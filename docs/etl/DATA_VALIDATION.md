# Validación y conciliación del ETL

> Estado: **aprobado** (D-36) e **implementado** en `apps/migracion/validacion.py` y `carga.py` (etapa 3,
> 08-dic-2026), salvo lo que lista el §7. Tres niveles: **por registro** (antes de cargar), **por lote**
> (conteos) y **conciliación** (dinero: Excel recalculado = staging = plataforma, con cada diferencia explicada).
> Un lote solo puede cargarse en definitivo si pasa las compuertas del §5.

## 1. Validaciones por registro (staging)

Resultado: VALIDO, REVISAR (carga con marca) o BLOQUEADO (no carga). Cada falla agrega un código a `motivos`.

| Código | Entidad | Validación | Si falla |
|---|---|---|---|
| V-G1 | Todas | Campos que la plataforma exige (cliente, empresa, fecha, valor…) presentes y con tipo correcto | BLOQUEADO |
| V-G2 | Todas | Dependencias resueltas: la clave natural de cada FK existe en el staging como VALIDO/REVISAR o ya cargada | BLOQUEADO (`dependencia_no_resuelta`) |
| V-G3 | Todas | Datos fuera de columnas, fórmulas con error, valores en texto | REVISAR |
| V-G4 | Todas | Origen: al menos una `FilaCruda` enlazada | Error del ETL (el lote falla) |
| V-T1 | Terceros | Homologación APROBADA | BLOQUEADO |
| V-T2 | Terceros | Unicidad del nombre canónico (sin mayúsculas) contra la plataforma | BLOQUEADO hasta decidir |
| V-P1 | Proyecto | `mes` 1–12, año 2026 (o 2025 en saldo inicial), `fecha_fin ≥ fecha_inicio`, valor ≥ 0 | BLOQUEADO |
| V-P2 | Proyecto | Valor 0 o vacío (Q-08) | REVISAR (D-16) |
| V-P3 | Proyecto | Σ desglose vs neto: igual; o neto = desglose × 1,04966; o neto = desglose ÷ 0,95034 (P-08). Otro caso → `neto_distinto_de_desglose` | REVISAR |
| V-D1 | Documento | Subtotal = Σ neto de sus trabajos; reparto = subtotal | BLOQUEADO si no cuadra |
| V-D2 | Documento | IVA y total calculados vs Excel (diferencia > 1 peso) | REVISAR (informativo) |
| V-D3 | Documento | Fecha de emisión presente (B-6) | BLOQUEADO |
| V-D4 | Documento | Número único: factura por empresa; cuenta de cobro repetida → aviso (B-2) | BLOQUEADO / REVISAR |
| V-D5 | Documento | Cliente del documento = cliente de todos sus trabajos (Q-30) | BLOQUEADO |
| V-D6 | Documento | Subtotal, IVA y total = los de la factura electrónica de la DIAN, al centavo (D-38). Obligatorio en el saldo inicial | BLOQUEADO (`difiere_de_factura_dian`, `sin_valores_dian`) |
| V-R1 | Recaudo ZËO | Recibido en INGRESOS MES vs V RECIBIDO de 2026 GENERAL para el mismo documento | Informativo (alimenta C-05) |
| V-R2 | Recaudo | Cliente del texto = cliente de los documentos aplicados | REVISAR |
| V-R3 | Recaudo | Aplicado + retenciones ≤ saldo del documento (después de los recaudos anteriores en orden de fecha) | BLOQUEADO (R-P5) |
| V-R4 | Recaudo | Fecha ≥ emisión del documento | REVISAR |
| V-C1 | Costo | Valor > 0, proveedor aprobado, categoría reconocida | BLOQUEADO / no se crea si 0 |
| V-C2 | Costo | Enlace al trabajo ÚNICO / AMBIGUO / SIN_TRABAJO | REVISAR si no es único |
| V-C3 | Pago proveedor | Σ aplicaciones + retenciones = valor del egreso | BLOQUEADO |

## 2. Validaciones de integridad al cargar (base de datos)

Se cargan dentro de una transacción: si una restricción de PostgreSQL o una regla de servicio falla, **se revierte el
lote entero** y el registro que falló queda en el reporte con el mensaje. Las restricciones que actúan: unicidades
(terceros, documento, aplicaciones), CHECK de montos (`total = subtotal + IVA`, no negativos), FK `PROTECT`, más las
reglas de los servicios (`ETL_ARCHITECTURE.md` §3.3). Después de cargar (antes de confirmar) se comprueba:

| Código | Comprobación |
|---|---|
| V-I1 | Cada `VinculoCarga` apunta a un objeto que existe, y cada objeto creado por el lote tiene su vínculo |
| V-I2 | Ningún saldo negativo: documentos (total − aplicado − retenciones ≥ 0), costos (valor − pagado ≥ 0) |
| V-I3 | Reparto de cada documento = su subtotal |
| V-I4 | Ningún objeto huérfano: documento sin proyecto, aplicación sin recaudo, costo sin proveedor |
| V-I5 | Cada registro REVISAR cargado tiene su `MarcaRevision` |

## 3. Conteos por lote

Para cada entidad y en total, el reporte trae:

| Conteo | Definición |
|---|---|
| Filas crudas | Filas con datos de las hojas fuente |
| Extraídos | Registros de staging generados |
| Válidos / Revisar / Bloqueados / Excluidos / Sin destino | Por estado, con desglose por motivo |
| Duplicados detectados | Por R-U1 (unidos), R-U2 (propuestos), R-U3 |
| Cargados | Creados en este lote · ya existían (idempotencia) · conflictos (cambiaron desde la carga anterior) |
| Rechazados por la base | Fallas de restricción o servicio |
| Relaciones sin resolver | FKs no resueltas por tipo (tercero sin homologar, documento sin trabajo, costo ambiguo…) |
| Nulos | Por campo opcional: cuántos quedaron vacíos (NIT, cuenta, fecha de pago…) |

Ecuación obligatoria por entidad: **extraídos = válidos + revisar + bloqueados + excluidos + sin destino**, y
**válidos + revisar = cargados + ya existían + rechazados**. Si no cierra, el lote falla.

## 4. Conciliación de dinero

### 4.1 Método

Tres cifras por control, calculadas por **caminos independientes**:

1. **Excel recalculado**: suma directa sobre `FilaCruda` con el perfil de la hoja (código separado de la
   transformación, sin reglas de limpieza salvo leer el número). Nunca se usan los `TOTAL MES` del Excel.
2. **Staging**: suma por estado.
3. **Plataforma**: consulta a las tablas de negocio de lo creado por el lote (dentro de la transacción en ensayo).

**Excel = cargado + bloqueado + excluido + sin destino + ajustes explicados**, con **diferencia residual 0**. Un
ajuste explicado es una transformación con motivo (p. ej. IVA quitado a cuentas de cobro, D-15); cada uno se lista.

### 4.2 Controles

Las cifras de referencia son las del análisis (archivos del 06-dic-2026, `RESULTADOS_VALIDACION.md`): el ETL debe
reproducirlas desde la capa cruda; si difieren, se investiga antes de seguir.

| Código | Control | Referencia del análisis |
|---|---|---|
| C-01 | Neto de trabajos ZËO 2026 (Σ VT NETO, sin totales) | 232.338.710 en 105 trabajos (el `TOTAL AÑO` del Excel dice 190.168.710: rangos errados) |
| C-02 | Neto de trabajos JB 2026 | 34.790.700 en 53 trabajos |
| C-03 | Facturas ZËO 2026: cantidad, neto, IVA, total | 62; 183.245.710; 34.816.684,90; 218.062.394,90 |
| C-04 | Cuentas de cobro (JB y las del libro de ZËO): cantidad y neto | JB 9 por 22.380.000; libro ZËO 6 por 8.950.000 (sin IVA, D-15) |
| C-05 | Recibido ZËO en 2026 (INGRESOS MES) y su conciliación con 2026 GENERAL | 224.217.717; diferencia 37.013.755 explicada en 5 partidas |
| C-06 | Saldo inicial 2025: documentos y valor | 9 facturas, 40.284.832 |
| C-07 | Retenciones registradas en recaudos (R-P3) | ≤ 9.530.614,94 (lo que no cuadre al peso queda como saldo) |
| C-08 | Cartera abierta resultante por cliente | Documentos sin evidencia de pago 26.498.528,90 + los de P-39 y P-47 (separados) |
| C-09 | Costos PROV con valor | 88.678.300 (140 renglones con valor de 192) |
| C-10 | Costos por empresa del trabajo | ZËO 72.832.300; JB 8.316.000; ambiguos 4.830.000; sin trabajo 2.700.000 |
| C-11 | Pagos a proveedores cargados (con retenciones) vs egresos de proveedor | Conciliados 38 grupos: costos 58.627.300 = pagado 57.555.271 + retenciones 1.072.029 |
| C-12 | Egresos totales (staging, sin destino hasta la fase 9) | 228.408.838 en 184 filas |
| C-13 | Gastos fijos planeados (staging) | 41.532.069 |
| C-14 | IVA generado por mes de emisión vs CONTROL IVA | 34.816.684,90 vs 31.393.966 (diferencia explicada en parte, Q-23) |
| C-15 | Por pagar resultante = costos − pagos aplicados − retenciones, separado en confirmado / por confirmar (B-9) | Por pagar según Excel 3.400.000 sin fecha + 26.651.000 por confirmar |
| C-16 | **Retención en la fuente a proveedores vs formulario 350** (D-39), por mes: declarado (servicios, `DeclaracionRetencion`) − cargado − explicado = 0. La explicación es una decisión de una persona (`C-16|AAAA-MM`, `diferencia_explicada`): p. ej. retenciones a egresos que no están en PROV. Un mes con retenciones sin declaración registrada deja el control pendiente | Lo declarado lo entrega la contadora (P-82) |

Para cada control el reporte muestra: cifra Excel, cargado, partidas explicadas (con su lista) y residual.

### 4.3 Coherencia de saldos

- Σ saldo de documentos = Σ total − Σ aplicado − Σ retenciones (por empresa y cliente).
- Σ saldo de costos = Σ valor − Σ aplicado − Σ retenciones (por empresa y proveedor).
- Ningún recaudo sin aplicar; ningún pago a proveedor sin aplicar (los que no cuadran no se cargan, R-G4).
- El tablero y los reportes de la plataforma, consultados después de la carga de ensayo, dan las mismas cifras que el
  reporte del ETL (C-03, C-05, C-08, C-15).

## 5. Compuertas para una carga definitiva

| # | Compuerta |
|---|---|
| 1 | Existe un lote de **ensayo** con los mismos archivos (hash) y la misma versión de reglas, revisado y aprobado por Andrés |
| 2 | Las ecuaciones de conteo (§3) cierran |
| 3 | Todos los controles C-01…C-15 con residual 0 |
| 4 | V-I1…V-I5 sin fallas |
| 5 | Todas las homologaciones de los registros a cargar están APROBADAS |
| 6 | Respaldo de la base (`pg_dump`) hecho en la misma corrida, antes de cargar |
| 7 | Los BLOQUEADOS y SIN_DESTINO están listados con su motivo en el reporte (se pueden cargar después en otro lote) |
| 8 | Si se carga la fase 7: C-16 con lo declarado en el formulario 350 de cada mes con retenciones (D-39) |

## 6. Validaciones periódicas

`etl_validar` vuelve a correr los controles contra la plataforma en cualquier momento (sin cargar): detecta si alguien
cambió o anuló en la plataforma algo importado (diferencia contra el lote) y lista las marcas de revisión pendientes.
Devuelve código de salida ≠ 0 si hay diferencias, para poder programarlo. *(No construido en la etapa 3: ver §7.)*

## 7. Estado de la implementación (etapa 3)

| Qué | Estado |
|---|---|
| Validaciones por registro (§1) | Implementadas como motivos en la transformación. V-D1 y V-D5 bloquean; V-R2, V-R4 y V-D2 dejan REVISAR o informativo |
| Integridad al cargar (§2) | V-I1, V-I2, V-I3 y V-I5 en `verificar_carga`, más el cuadre **staging = plataforma** por entidad. V-I4 no tiene comprobación propia: lo garantizan las FK obligatorias con `PROTECT` |
| Conteos (§3) | Por entidad y estado en `Lote.conteos`; resultado de cada ensayo o carga (creado, ya_existia, conflicto, rechazado) en `Lote.resultado_carga` |
| Controles (§4.2) | **Implementados:** C-01, C-02, C-03, C-04, C-05, C-06, C-07, C-09, C-11, C-12, C-13 y C-16 (D-39), cada uno con Excel, staging, partidas explicadas y residual. **Pendientes para el piloto:** C-08 (cartera por cliente), C-10 (costos por empresa), C-14 (IVA por mes vs CONTROL IVA) y C-15 (por pagar confirmado / por confirmar): el reporte los muestra como "pendiente" |
| Compuertas (§5) | Implementadas en `carga.compuertas`: ensayo correcto del mismo lote y fases, aprobación (`etl_aprobar`), misma versión de reglas, decisiones y homologaciones, permiso `migracion.cargar_definitivo`, respaldo `pg_dump` y, para la fase 7, lo declarado en el formulario 350 (C-16). El ensayo falla (y por lo tanto bloquea la compuerta 1) si un cuadre o un control no da 0, si la ecuación de conteo no cierra, si falla V-I o si un servicio rechaza un registro. Los **conflictos** (algo ya cargado que cambió) no lo hacen fallar: se listan y no se tocan |
| Validación periódica (§6) | **No construida** (`etl_validar`). Hoy la misma verificación corre en cada ensayo. Se construye cuando haya datos importados que vigilar (después de la carga controlada) |

Las cifras de referencia del §4.2 son del análisis de los Excel reales; el ETL las reproducirá en el piloto (etapa 4).
En las pruebas, los controles se verifican con libros sintéticos.
