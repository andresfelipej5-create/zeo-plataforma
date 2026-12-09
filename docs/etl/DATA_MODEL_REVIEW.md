# Revisión del modelo de datos frente a la migración

> Estado: **aprobado** (D-36, 08-dic-2026) e **implementado** en E8-0 salvo `VinculoCarga` (llega con la app
> `migracion`). Reglas de detalle de la implementación: T-48 y T-49 en `docs/DECISIONS.md`.
> Diagnóstico original (07-dic-2026): Responde la pregunta: *¿puede el modelo actual
> guardar toda la información de los Excel sin perder datos ni relaciones?* **Respuesta corta: no del todo.** El núcleo
> comercial (clientes, proyectos, documentos, recaudos con documento, costos) sí cabe; hay **9 brechas** que impiden
> cargar una parte sin perder información o sin inventarla. Abajo están, con la propuesta para cada una. Hasta que se
> aprueben, los registros afectados se quedan en staging (no se pierden) y no se cargan.
>
> Cifras: conteos del staging del análisis (`02_Analisis_datos_cliente/datos_intermedios/`, archivos del 06-dic-2026).

## 1. Modelo actual (resumen)

| Grupo | Entidades | Notas |
|---|---|---|
| Base | `Empresa` (ZËO, JB), `Usuario` | Toda entidad de negocio lleva `empresa` |
| Catálogos | `CategoriaConcepto`, `CuentaBancaria`, `ParametroTributario` (vigencias) | Tablas, no columnas fijas |
| Terceros | `Cliente` (+ `ContactoCliente`), `Proveedor` (+ `ProveedorDatosSensibles` 1:1, M:N con categorías) | Separados: un tercero con doble papel existe en las dos tablas |
| Comercial | `Cotizacion` (+ ítems, versiones) → `Proyecto` 1:1 (opcional) | |
| Operación | `Proyecto` 1:N `ProyectoDesglose`, 1:N `Programacion` | |
| Cobro | `DocumentoCobro` N:M `Proyecto` vía `DocumentoCobroProyecto` (D-26); `Recaudo` N:M `DocumentoCobro` vía `RecaudoAplicacion` (con retenciones) | Saldos calculados, nunca guardados |
| Pago | `CostoProyecto` (proyecto opcional, empresa propia); `PagoProveedor` N:M `CostoProyecto` vía `PagoProveedorAplicacion` | |
| Auditoría | `ModeloBase`: creado/actualizado en/por | Sin historial de valores (A-15) |

**Relaciones clave**: Cliente 1:N Proyecto · Proyecto 1:1 Cotización · Proyecto N:M Documento · Documento N:M Recaudo ·
Proyecto 1:N Costo · Costo N:M PagoProveedor · Proveedor 1:N Costo y Pago. Todas las FK son `PROTECT` (salvo hijos
directos con `CASCADE`). Restricciones en la base: unicidades (nombre de tercero sin mayúsculas, documento de identidad,
número de documento por empresa y tipo, aplicación única por par), montos no negativos, `total = subtotal + IVA`,
vencimiento ≥ emisión, mes 1–12.

**Juicio de balance**: el modelo no está sobre-normalizado (no hay supertabla "Tercero", ni tablas de dirección,
ni libro contable de doble partida) y no hace falta agregarlas para migrar. Se mantiene así. Lo que falta son
**piezas puntuales** (abajo), no una reestructuración.

## 2. Factibilidad por tipo de dato

### 2.1 Mapea directo (solo limpieza de formato)

| Dato | Destino |
|---|---|
| Valor neto del trabajo, mes, notas | `Proyecto.valor_neto`, `anio`, `mes`, `notas` |
| Desglose TRANSP/ASIST/EQPO/POST/FOTOS/VIDEO | `ProyectoDesglose` (una fila por categoría con valor) |
| Número, fecha de radicado, neto, IVA de factura | `DocumentoCobro` |
| Valor de costo, proveedor, documento del proveedor | `CostoProyecto` |

### 2.2 Requiere transformación

| Dato | Transformación | Regla |
|---|---|---|
| Fechas en texto (`15/04/26`, `P06/03/26`) | a fecha, con la "P" como marca de pagado (D-11) | `ETL_TRANSFORMATION_RULES.md` R-F |
| Día del trabajo + sección de mes | `fecha_inicio`, `anio`, `mes`; "5 DIAS" → sin día | R-F4 |
| Cliente/referencia en una celda (`X (MARCA)`, `X/MARCA`) | cliente + referencia | R-T2 |
| Número de documento (`ZEO 96`, `ZO94`, `CC OO1`) | normalizado, original conservado | R-D |
| Banco (`B/C`, `BAN/COLOMBIA`, `RAPPY`) | código de cuenta | R-C |
| Recibido vs facturado | recaudo + retenciones solo si cuadran al peso | R-P |
| Columna "fecha de pago" de PROV | pago aplicado solo si hay egreso que lo pruebe | R-G |

### 2.3 Requiere normalización (deduplicar)

| Dato | Problema | Tratamiento |
|---|---|---|
| Clientes | 44 propuestos desde ~70 variantes | Homologación **propuesta**, aprobación humana (principio 4) |
| Proveedores | 35 propuestos | Igual |
| Documentos | Un mismo documento en 2–4 hojas (Q-04) | Se arma uno solo por clave `(empresa, tipo, número)`; las hojas derivadas solo validan |
| Trabajos en los dos libros | 4 casos (Q-01) | D-13: cuenta de cobro ⇒ ingreso JB; la fila de ZËO es de control (EXCLUIDA como ingreso, con motivo) |

### 2.4 Duplicados entre archivos

`CG_ZEO` y `CG_JB` no se referencian entre sí. Cruces detectados: trabajos repetidos (Q-01), producción repartida (Q-02,
no es duplicado), costos de trabajos JB en el PROV de ZËO (Q-26, 44 renglones), cuentas de cobro de JB anotadas en el
libro de ZËO (D-15). Ninguno se resuelve por nombre: todos se emparejan por **(cliente homologado, fecha, valor,
documento)** y quedan como propuesta en staging.

### 2.5 Campos faltantes

| Falta | Cuántos | ¿El modelo lo exige? | Tratamiento |
|---|---|---|---|
| NIT, correo, plazo de clientes | todos | No | Se cargan vacíos; P-49 |
| Documento y datos de pago de proveedores | todos | No | D-35: solo nombre |
| Fecha de emisión de documento | 16 (9 de 2025, 2 anulados, 5 de 2026) | **Sí** | Brecha B-6 |
| Cuenta del recaudo | 5 de 70 ingresos de ZËO; **todos** los de JB (su libro no tiene columna de cuenta) | **Sí** | Brecha B-3 |
| Cliente del trabajo | 1 real (Q-10) | **Sí** | Decisión manual; si no, BLOQUEADO |
| Fecha de pago con valor vacío | 6 documentos (P-39) | — | No se crea recaudo (no se inventa) |
| Valor del costo | 47 renglones | No (permite 0) | No se crean costos en 0: quedan en staging como lista para Johan |

### 2.6 Datos sin entidad en la plataforma

| Dato | Filas | Destino futuro | Mientras tanto |
|---|---|---|---|
| Egresos que no son pago de un costo (impuestos, nómina, créditos, compras, servicios, personales…) | 117 de 184 | `Egreso` (A-09, etapa 10) | Staging **SIN_DESTINO**, completos y trazables |
| Pagos a proveedor que no cuadran con costos | 29 egresos (Q-37) | `Egreso` categoría proveedor o pago sin aplicar | Ídem |
| Préstamo de un particular, traslado a RAPPI | 2 | Movimiento de tesorería (A-07) | Ídem |
| Gastos fijos planeados | 186 (concepto × mes) | `GastoFijo` (A-09) | Ídem |
| Inventario de equipos, compras planeadas | 63 + planeadas | Módulo inventario (A-12, RF-81) | Ídem |
| Catálogo de tarifas | 176 | Catálogo de tarifas (A-12) | Ídem |
| Equipo propio como costo | 6 | A-10 | REVISAR en staging |

### 2.7 Datos históricos con tratamiento especial

- **Facturas de 2025 cobradas en 2026** (9; 40.284.832): proyecto técnico "Saldo inicial 2025" por cliente (D-34).
- **Anuladas** (ZEO116 → ZEO126, ZEO155 → ZEO156): se cargan como `ANULADO`, enlazadas al proyecto de la que las
  reemplaza (brecha B-7).
- **Costos de 2025 pagados en 2026** y bloques de liquidación de PROV 222–447: solo para conciliar pagos (Q-06).

### 2.8 Lo que **no** se migra (y por qué)

| Dato | Por qué |
|---|---|
| Filas `TOTAL MES`, `TOTAL AÑO` y copias bajo `TOTAL AÑO` (Q-05) | Son cálculos (y varios están mal); la plataforma recalcula |
| Hojas CARTERA, CONTROL IVA, BALANCE, INGRESOS MES de facturas ya en GENERAL | Derivadas (Q-04); se usan para validar. INGRESOS MES **sí** es la fuente del dinero recibido de ZËO |
| Columnas de BALANCE "TOTAL FACTURADO 2026/2025" y su segundo bloque | No se pueden reconstruir con los libros |
| Canjes 2023–2025 de CARTERA | D-17 (solo 2026) |
| Color de las filas | No es estado (confirmado por el cliente) |
| `Proveedores.xlsx` | D-35, datos sensibles sin autorización |
| `Ejemplo Cotizacion.xlsx` | Es el formato, no un historial: no hay cotizaciones históricas que migrar |
| Transcripción de la reunión | No es fuente de datos |

Nada de lo anterior se pierde: los archivos quedan en la capa cruda y las filas en `FilaCruda`.

## 3. Brechas: lo que no se puede representar hoy

> Cada brecha dice qué dato la causa, qué pasa si no se resuelve y la propuesta. Las marcadas **aprobada** ya tienen
> decisión (D-33); falta implementarlas. Las demás necesitan aprobación de Andrés.

| ID | Brecha | Dato afectado | Propuesta | Estado | Etapa de carga que bloquea |
|---|---|---|---|---|---|
| **B-1** | Trazabilidad de importación | Todos | `VinculoCarga` en `migracion` (llave de idempotencia) + campo `origen_importacion` (A-01) en `Cliente`, `Proveedor`, `Recaudo`, `PagoProveedor` como **etiqueta visible** | A-01 aprobada; `VinculoCarga` **nueva, a aprobar** | Todas |
| **B-2** | Cuentas de cobro con número repetido | CC001 (×2 en JB), CC002 (×3), CC004 (×3); mismos números en ZËO y JB (Q-29). La restricción `(empresa, tipo, número)` rechaza la carga | La unicidad solo para **facturas** (la DIAN garantiza su numeración): `UniqueConstraint(empresa, tipo, número, condition=tipo=FACTURA)`. Para cuentas de cobro, el servicio **avisa** si el número ya existe y lo permite con confirmación. Sin renumerar ni sufijos inventados | A-06 aprobada (esta es la forma concreta; P-36 sigue abierta) | 6 |
| **B-3** | Recaudo sin cuenta, en efectivo o en canje | 5 ingresos sin cuenta; cobros en efectivo/canje (D-12, P-50); recaudos de JB sin libro de caja | `Recaudo.medio` (BANCO / EFECTIVO / CANJE), `cuenta` opcional en la base (el servicio la sigue exigiendo para BANCO), y `RecaudoAplicacion` a un **proyecto** sin documento (`documento` o `proyecto`, exactamente uno, con CHECK) | A-16 aprobada | 8 |
| **B-4** | Retenciones que ZËO practica a proveedores | 23 de 38 pagos conciliados | `PagoProveedorAplicacion.retencion_fuente`, `retencion_ica`; saldo del costo = valor − Σ(aplicado + retenciones) | A-08 aprobada | 8 |
| **B-5** | Costo pagado por una empresa de un trabajo de la otra | 44 costos (8.316.000) de trabajos JB pagados por ZËO | El modelo **ya** separa `CostoProyecto.empresa` de `proyecto.empresa`; solo cambia la regla del servicio (`empresa` = quien paga, por defecto la del proyecto) | A-13 aprobada | 7 |
| **B-6** | Documento sin fecha de emisión | 16 documentos | **No inventar**: quedan BLOQUEADOS. Las 9 de 2025 y las anuladas son facturas electrónicas: la fecha está en el portal de la DIAN → pregunta nueva **P-54** a la administradora | **a aprobar** (pregunta) | 6 (40,3 M de saldo inicial dependen de esto) |
| **B-7** | Anulada sin enlace a su reemplazo | ZEO116, ZEO155 | `DocumentoCobro.reemplazado_por` (FK opcional) | A-03 **a aprobar** | 6 (si no, va en `notas`) |
| **B-8** | Registros "por revisar" | ~70 % de los registros (D-16) | **`core.MarcaRevision` genérica** (`content_type`, `object_id`, motivos, resuelta por/en) en lugar de dos columnas en ocho modelos. Está en `core` para que costos, recaudos y reportes puedan separar lo "por revisar" sin depender de `migracion` | A-17 aprobada (cambia la forma: **a aprobar**) | Todas |
| **B-9** | Costos que el Excel da por pagados sin un egreso que lo pruebe | 22 grupos, 26.651.000 (P-45) | Se cargan con su saldo y con `MarcaRevision` motivo `pagado_segun_excel_sin_egreso`. Los reportes de por pagar los muestran **aparte** ("por confirmar") hasta que Johan los resuelva. Así no se inventa un pago ni se infla el por pagar | **a aprobar** (toca selectors de costos/reportes) | 7–8 |

### 3.1 Brechas que se aplazan (los datos esperan en staging)

| Ajuste | Por qué se aplaza |
|---|---|
| A-07, A-09 (tesorería, egresos, gastos fijos) | Módulo nuevo de la etapa 10. Sus datos esperan como SIN_DESTINO; el plan de migración los carga en su fase (9) |
| A-05 (IVA exento) | Depende de P-42; ZEO126 se carga como dice el Excel, con marca |
| A-10 (equipo propio) | 6 renglones (uno con 300.000); esperan la decisión |
| A-12 (inventario, tarifas) | Sin proceso que los use todavía |
| A-15 (historial de cambios) | Necesita dependencia nueva (aprobación aparte). El ETL no la necesita: `Lote` + `VinculoCarga` ya registran qué cargó cada corrida |

### 3.2 Restricciones de servicios que el histórico no cumple

| Servicio | Regla | Caso histórico | Tratamiento |
|---|---|---|---|
| `registrar_recaudo` | lo aplicado + retenciones ≤ saldo | 4 recibidos mayores que lo facturado (Q-13) | BLOQUEADO hasta decisión (p. ej. ZEO143 + ZEO144 en un recaudo, Q-07) |
| `registrar_pago_proveedor` | al menos un costo | pagos sin costo (Q-37) | Esperan a `Egreso` (etapa 10), no se fuerza |
| `registrar_documento` | IVA lo calcula la empresa | cuentas de cobro con IVA en el libro de ZËO (Q-33) | Se carga sin IVA (D-15); la diferencia queda en el reporte |
| `guardar_costo` | empresa = la del proyecto | B-5 | Ajuste A-13 |

## 4. Observaciones del modelo (sin cambio propuesto)

- `CuentaBancaria` no tiene empresa: las cuentas son de ZËO, y JB no tiene libro de caja. No bloquea; se revisará en
  la etapa 10 (tesorería).
- `origen_importacion` no tiene índice: no hace falta, la búsqueda de idempotencia va por `VinculoCarga` (único).
- Terceros con doble papel quedan en `Cliente` y `Proveedor` por separado (decisión vigente): no se unen.
- No hay cotizaciones históricas: los proyectos importados quedan con `cotizacion = NULL` (RF-31 lo permite).

## 5. Cambios de modelo que se piden aprobar

| # | Cambio | Migración | Destructiva |
|---|---|---|---|
| 1 | App `migracion` con `ArchivoFuente`, `FilaCruda`, `Lote`, `RegistroStaging`, `Homologacion`, `Decision`, `VinculoCarga` | Nueva | No |
| 2 | `core.MarcaRevision` (B-8) | Nueva | No |
| 3 | `origen_importacion` en 4 modelos (A-01) | Agrega columna vacía | No |
| 4 | Unicidad condicional del número de documento (B-2) | Reemplaza una restricción por otra más laxa | No (no borra datos) |
| 5 | `Recaudo.medio`, `cuenta` opcional, `RecaudoAplicacion.proyecto` (B-3) | Agrega columnas; `documento` pasa a opcional | No |
| 6 | Retenciones en `PagoProveedorAplicacion` (B-4) | Agrega columnas con 0 | No |
| 7 | Regla de empresa del costo (B-5) | Sin migración | — |
| 8 | `DocumentoCobro.reemplazado_por` (B-7) | Agrega columna | No |

Todas son no destructivas (D-33). Los cálculos de saldo cambian solo en B-4 (las retenciones a proveedores
cuentan como pagado) y B-9 (por pagar separado en confirmado / por confirmar): **son fórmulas de dinero y las decide
Andrés** (CLAUDE.md §9).
