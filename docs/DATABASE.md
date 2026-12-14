# Base de datos

Motor: **PostgreSQL 16**. Los modelos de Django (`backend/apps/*/models.py`) son la **fuente de verdad**;
este documento los describe. El diccionario de datos (sección 6) se genera con
`python ../tools/generar_diccionario.py` desde `backend/` y debe regenerarse cuando cambie un modelo.

## 1. Principios de diseño

1. **Un solo registro para ZËO y JB**: cada tabla de negocio tiene `empresa_id` → `core_empresa` (RN-01).
2. **Conceptos como filas, no columnas**: transporte, asistencia, equipo… son filas de `catalogos_categoriaconcepto`.
   Agregar "impresión" u "obra" no cambia el modelo (RN-10).
3. **Los saldos no se guardan, se calculan**: cartera = total − aplicaciones; por pagar = costo − aplicaciones de pagos.
   Así "registrar un pago actualiza todo" sin procesos que se desincronicen (RF-05).
4. **Pagos N:M**: un pago recibido puede cubrir varias facturas, y un pago a proveedor varios costos (tablas `*_aplicacion`).
5. **Copia de porcentajes**: cotizaciones guardan el % de IVA/retenciones usado; los parámetros tienen vigencia.
   Un cambio de tarifa no altera documentos ya emitidos.
6. **Dinero en `NUMERIC(14,2)`** (hasta 999.999.999.999,99). Nunca `float`.
7. **Integridad en la base**: llaves foráneas con `PROTECT` en datos de negocio (no se borra un cliente con proyectos),
   `CHECK` de no negativos y de cuadre, `UNIQUE` de consecutivos.
8. **Auditoría**: todas las tablas de negocio heredan `creado_en`, `actualizado_en`, `creado_por_id`, `actualizado_por_id`.
9. **Trazabilidad con el Excel**: `origen_importacion` ("archivo|hoja|fila") en clientes, proveedores, proyectos,
   costos, documentos, recaudos y pagos a proveedores (A-01, B-1). Lo que se importa con inconsistencias queda con
   una **marca por revisar** (`core_marcarevision`, una tabla para todos los modelos, B-8, D-16).
10. **Extensible**: módulos futuros (inventario, egresos, DIAN) se agregan como apps nuevas que referencian las
    tablas existentes, sin modificarlas.

## 2. Modelo entidad-relación

```mermaid
erDiagram
  core_empresa ||--o{ cotizaciones_cotizacion : emite
  core_empresa ||--o{ proyectos_proyecto : ejecuta
  core_empresa ||--o{ facturacion_documentocobro : factura
  core_empresa ||--o{ recaudos_recaudo : recibe
  core_empresa ||--o{ costos_costoproyecto : asume
  core_empresa ||--o{ costos_pagoproveedor : paga

  terceros_cliente ||--o{ terceros_contactocliente : tiene
  terceros_cliente ||--o{ cotizaciones_cotizacion : solicita
  terceros_cliente ||--o{ proyectos_proyecto : contrata
  terceros_cliente ||--o{ recaudos_recaudo : paga

  cotizaciones_cotizacion ||--|{ cotizaciones_cotizacionitem : contiene
  cotizaciones_cotizacion |o--o| proyectos_proyecto : "origina (al aprobar)"
  cotizaciones_cotizacion |o--o{ cotizaciones_cotizacion : "version anterior (D-32)"
  catalogos_categoriaconcepto ||--o{ cotizaciones_cotizacionitem : clasifica
  terceros_proveedor |o--o{ cotizaciones_cotizacionitem : "suministra (costo estimado)"

  proyectos_proyecto ||--o{ proyectos_proyectodesglose : "se desglosa"
  proyectos_proyecto ||--o{ proyectos_programacion : "se agenda"
  proyectos_proyecto ||--o{ costos_costoproyecto : genera
  proyectos_proyecto ||--o{ facturacion_documentocobro : "principal de"
  facturacion_documentocobro ||--|{ facturacion_documentocobroproyecto : "se reparte en (D-26)"
  proyectos_proyecto ||--o{ facturacion_documentocobroproyecto : "cubierto por"

  terceros_proveedor ||--o{ costos_costoproyecto : cobra
  terceros_proveedor ||--o{ costos_pagoproveedor : recibe
  terceros_proveedor ||--o| terceros_proveedordatossensibles : "datos privados"
  costos_pagoproveedor ||--|{ costos_pagoproveedoraplicacion : "se aplica a"
  costos_costoproyecto ||--o{ costos_pagoproveedoraplicacion : "se paga con"

  recaudos_recaudo ||--|{ recaudos_recaudoaplicacion : "se aplica a"
  facturacion_documentocobro |o--o{ recaudos_recaudoaplicacion : "se paga con"
  proyectos_proyecto |o--o{ recaudos_recaudoaplicacion : "cobro sin documento (B-3)"
  facturacion_documentocobro |o--o{ facturacion_documentocobro : "reemplazado por (B-7)"
  catalogos_cuentabancaria |o--o{ recaudos_recaudo : "entra a"
  catalogos_cuentabancaria |o--o{ costos_pagoproveedor : "sale de"

  core_empresa ||--o{ egresos_egreso : "paga (E10-1)"
  egresos_categoriaegreso ||--o{ egresos_egreso : clasifica
  catalogos_cuentabancaria |o--o{ egresos_egreso : "sale de"
  terceros_proveedor |o--o{ egresos_egreso : "recibe (sin un trabajo)"
  egresos_gastofijo |o--o{ egresos_egreso : "se paga con (E10-2)"
  egresos_gastofijo ||--o{ egresos_gastofijomes : "se planea por mes"
  egresos_categoriaegreso ||--o{ egresos_gastofijo : clasifica
  terceros_proveedor ||--o{ egresos_facturaegreso : "factura (T-56)"
  egresos_categoriaegreso ||--o{ egresos_facturaegreso : clasifica
  egresos_facturaegreso |o--o{ egresos_egreso : "se paga con (T-56)"
```

## 3. Reglas de negocio en la base y en los servicios

| Regla | Dónde se garantiza |
|---|---|
| Nombre de cliente/proveedor único sin importar mayúsculas | `UNIQUE(UPPER(nombre))` |
| Documento de identidad único si se registra | `UNIQUE(tipo_documento, numero_documento) WHERE numero_documento <> ''` |
| Consecutivo de cotización único por empresa | `UNIQUE(empresa_id, numero)` |
| Número de **factura** único por empresa (B-2) | `UNIQUE(empresa_id, tipo, numero) WHERE tipo = 'FACTURA'` |
| Cuenta de cobro con número repetido: solo con confirmación y antes de la fecha de corte (D-37) | **Servicio** (`facturacion.services.revisar_numero`) |
| Solo un documento anulado tiene reemplazo, y no es él mismo (B-7) | `CHECK solo_anulado_tiene_reemplazo`, `CHECK documento_no_se_reemplaza_a_si_mismo`; mismo cliente y empresa en el **servicio** |
| Aplicación de recaudo: a un documento **o** a un proyecto, nunca los dos (B-3) | `CHECK aplicacion_documento_o_proyecto` |
| Cobro sin documento: el trabajo no tiene documentos vigentes, sin retenciones, no pasa el valor neto; banco exige cuenta (T-48) | **Servicio** (`recaudos/services.py`) |
| Una sola marca pendiente por registro y motivo; resuelta ⇔ con fecha | `UNIQUE … WHERE resuelta = false`, `CHECK marca_resuelta_con_fecha` |
| Total del documento = subtotal + IVA | `CHECK documento_total_cuadra` |
| Vencimiento ≥ emisión | `CHECK documento_vencimiento_posterior` |
| Montos no negativos; pagos y aplicaciones > 0 | `CHECK` en cada tabla |
| Cotización aprobada tiene fecha de aprobación | `CHECK cotizacion_aprobada_tiene_fecha` |
| Ítem con fuente PROVEEDOR tiene proveedor | `CHECK item_proveedor_si_fuente_proveedor` |
| Mes 1–12; fecha fin ≥ inicio en proyectos | `CHECK` |
| Una categoría por proyecto en el desglose | `UNIQUE(proyecto_id, categoria_id)` |
| Empresa sin IVA (JB) → IVA = 0 en sus documentos | **Servicio** (`facturacion/services.py`, `calcular_iva`) |
| Tipo de documento según empresa (ZËO factura, JB cuenta de cobro) | **Servicio** (`tipo_de_documento`). Confirmado (D-15) |
| Aplicado a un documento no puede superar su saldo; un recaudo = un cliente y una empresa; valor recibido = Σ dinero aplicado | **Servicio** con `SELECT … FOR UPDATE` (`recaudos/services.py`, T-42) |
| Un recaudo anulado (`activo = false`) deja de contar en los saldos; un documento con pagos vigentes no se anula | **Servicio** |
| Aplicado de un pago a proveedor (dinero + retenciones, B-4) no supera el saldo del costo; valor del pago = Σ dinero | **Servicio** (etapa 4) |
| Empresa del documento = empresa del proyecto; cliente del recaudo = cliente de los documentos | **Servicio** |
| Empresa del costo = la que paga; por defecto la del proyecto; no cambia si tiene pagos (B-5) | **Servicio** (`costos.services.guardar_costo`) |
| Retenciones sugeridas = % vigente × subtotal (si supera base mínima) | **Servicio**. Base mínima P-07 |
| Reparto de un documento (D-26): un proyecto una sola vez, valor > 0 | `UNIQUE(documento_id, proyecto_id)`, `CHECK reparto_valor_positivo` |
| Σ reparto = subtotal; todos los proyectos del mismo cliente y empresa, no cancelados; incluye el principal | **Servicio** (`registrar_documento`, `validar_reparto`) |
| Versiones de cotización (D-32): solo se ajusta una aprobada; una sola versión abierta; al aprobar la nueva, la anterior queda REEMPLAZADA y el proyecto toma su valor y desglose | **Servicio** (`cotizaciones.services.ajustar`, `proyectos.services.actualizar_desde_version`) |
| Una versión nueva no puede valer menos que lo ya facturado al proyecto; un proyecto con facturas vigentes no se cancela | **Servicio** (validaciones registradas por facturación en proyectos) |
| Estados del proyecto (D-20): programado → en curso → realizado; cancelar desde programado/en curso; reabrir para corregir | **Servicio** (`proyectos.services.cambiar_estado`) |
| Factura de proveedor (T-56): total > 0, subtotal e IVA ≥ 0, número único por proveedor, CUFE único si no está vacío; retención del egreso ≥ 0 | `CHECK` y `UNIQUE` en `egresos_facturaegreso`, `CHECK` en `egresos_egreso` |
| Pago de una factura de proveedor: pago + retención ≤ saldo; retención solo con factura; con pagos vigentes no se anula | **Servicio** (`egresos.services.guardar_egreso`, `anular_factura_egreso`) |

Reglas que cruzan tablas van en servicios (`apps/<modulo>/services.py`) dentro de una transacción, con pruebas.

## 4. Cálculos derivados (no se almacenan)

```text
saldo_documento   = total − Σ(valor_aplicado + retencion_fuente + retencion_ica + otras_deducciones)
                    de recaudos vigentes (activo = true)
dias_vencido      = hoy − fecha_vencimiento   (si saldo > 0; rangos 1–30, 31–60, 61–90, > 90)
saldo_costo       = valor − Σ(valor + retencion_fuente + retencion_ica) de pagos a proveedor vigentes (B-4)
por_pagar         = Σ saldo_costo de costos SIN marca pendiente 'pagado_segun_excel_sin_egreso';
                    los que la tienen van aparte como "por confirmar" (B-9)
cobrado_sin_doc   = Σ valor_aplicado de aplicaciones a un proyecto (recaudos vigentes, B-3)
recaudado (flujo) = Σ valor_aplicado de recaudos vigentes, sin los CANJE (no es dinero, T-48)
vencimiento_costo = fecha + proveedor.dias_credito   (sin días de crédito → sin alerta)
saldo_factura_egreso = total − Σ(valor + retencion) de egresos vigentes con esa factura (T-56)
facturado_proyecto = Σ reparto.valor de documentos EMITIDOS que cubren el proyecto (antes de IVA, D-26)
parte_de_proyecto  = valor × reparto.valor / documento.subtotal   (flujo mensual filtrado por un proyecto)
margen_proyecto   = proyecto.valor_neto − Σ costos del proyecto
iva_mes           = Σ valor_iva de documentos EMITIDOS con fecha_emision en el mes
```

Si el rendimiento lo exige, se crearán **vistas** de PostgreSQL mediante migraciones (`RunSQL`), no tablas con saldos.

## 5. Estrategia de migraciones

- Toda modificación del esquema se hace en `models.py` + `python manage.py makemigrations`; **nunca** a mano en la base.
- Las migraciones se versionan en Git y se revisan antes de aplicar. `scripts/check.sh` falla si falta alguna.
- **Datos iniciales** (catálogos, empresas) como migraciones de datos (`RunPython`) idempotentes con `update_or_create`
  y función de reversa. Roles con el comando `configurar_roles` (necesita los permisos ya creados).
- Cambios que pueden perder datos (borrar/renombrar columnas, cambiar tipos) se hacen en dos pasos
  (agregar → migrar datos → quitar) y **requieren consulta** (ver CLAUDE.md).
- Producción: respaldo antes de `migrate`; `migrate` como paso del despliegue.
- Las pruebas corren sobre PostgreSQL real (no SQLite) para validar restricciones y funciones.

### Datos iniciales incluidos

| Tabla | Registros | Fuente |
|---|---|---|
| core_empresa | ZEO (ZËO SAS, NIT 901900431-1, responsable IVA), JB (persona natural, sin IVA) | Cotización, Excel JB |
| catalogos_categoriaconcepto | TRANSP, ASIST, EQPO, POSTPRO, FOTOS, VIDEO, ESPACIO | Columnas del Excel; ESPACIO por la reunión (8:28) |
| catalogos_cuentabancaria | BC (Bancolombia), RAPPI (Rappi) | Columna ING PAGO; reunión 7:25 |
| catalogos_parametrotributario | IVA 0,19; RTE_FTE 0,04; RTE_ICA 0,00966 (2025 y desde 2026-01-01, base mínima sin definir); RF_SERV_D 0,04 y RF_SERV_ND 0,06 (desde 2025-01-01) | Cotización, D-38, D-39 |
| egresos_categoriaegreso | IMPUESTOS, NOMINA, CONTABILIDAD, ARRIENDO y SERVICIOS (gasto fijo), COMPRAS, CREDITOS, PROVEEDORES (sin un trabajo), RETIROS (P-48), OTROS | EGRESOS MES y GASTOS FIJOS MES (roadmap, E10-1) |
| auth_group | Administrador, Operación, Contabilidad (propuesta) | SECURITY.md |

No hay datos semilla de clientes ni proveedores: llegan por la migración del Excel (DATA_MIGRATION.md).
**Nunca** se incluyen datos de `Proveedores.xlsx` en semillas ni en pruebas.

## 6. Diccionario de datos

Los campos de auditoría (`creado_en`, `actualizado_en`, `creado_por_id`, `actualizado_por_id`) existen en todas las
tablas de negocio; se muestran solo en `core_empresa`.

#### `core_usuario` (Usuario)

Usuario de la plataforma. Los roles se manejan con Grupos de Django (Administrador, Operación, Contabilidad). Ver docs/SECURITY.md.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| password | varchar(128) | no |  |
| last_login | timestamp with time zone | sí |  |
| is_superuser | boolean | no | defecto False; Indica que este usuario tiene todos los permisos sin asignárselos explícitamente. |
| username | varchar(150) | no | único; Requerido. 150 carácteres como máximo. Únicamente letras, dígitos y @/./+/-/_  |
| first_name | varchar(150) | no |  |
| last_name | varchar(150) | no |  |
| email | varchar(254) | no |  |
| is_staff | boolean | no | defecto False; Indica si el usuario puede entrar en este sitio de administración. |
| is_active | boolean | no | defecto True; Indica si el usuario debe ser tratado como activo. Desmarque esta opción en lugar de borrar la cuenta. |
| date_joined | timestamp with time zone | no |  |
| groups | M:N → auth_group | — | Los grupos a los que pertenece este usuario. Un usuario tendrá todos los permisos asignados a cada uno de sus grupos. |
| user_permissions | M:N → auth_permission | — | Permisos específicos para este usuario. |

#### `core_empresa` (Empresa)

Quién factura: ZËO SAS (persona jurídica) o JB (persona natural).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| creado_en | timestamp with time zone | no |  |
| actualizado_en | timestamp with time zone | no |  |
| creado_por_id | FK → core_usuario | sí |  |
| actualizado_por_id | FK → core_usuario | sí |  |
| codigo | varchar(10) | no | único |
| nombre | varchar(150) | no |  |
| tipo_persona | varchar(10) | no | valores: JURIDICA, NATURAL |
| numero_documento | varchar(20) | no |  |
| digito_verificacion | varchar(1) | no |  |
| responsable_iva | boolean | no | Si es False, sus documentos de cobro no llevan IVA (caso JB). |
| activo | boolean | no | defecto True |

#### `core_marcarevision` (MarcaRevision)

Un registro de cualquier módulo marcado "por revisar", con el motivo (D-16, B-8).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| creado_en | timestamp with time zone | no |  |
| actualizado_en | timestamp with time zone | no |  |
| creado_por_id | FK → core_usuario | sí |  |
| actualizado_por_id | FK → core_usuario | sí |  |
| content_type_id | FK → django_content_type | no |  |
| object_id | bigint | no |  |
| motivo | varchar(60) | no | Código del motivo, p. ej. pagado_segun_excel_sin_egreso. |
| detalle | text | no | Qué se encontró, en palabras para la persona que revisa. |
| origen | varchar(120) | no | Quién la puso: archivo|hoja|fila o lote. |
| resuelta | boolean | no | defecto False |
| resuelta_por_id | FK → core_usuario | sí |  |
| resuelta_en | timestamp with time zone | sí |  |
| resolucion | text | no | Qué se decidió al revisarla. |

Restricciones: `marca_pendiente_unica`, `marca_resuelta_con_fecha`

Índices adicionales: (content_type, object_id); (motivo, resuelta)

#### `catalogos_categoriaconcepto` (CategoriaConcepto)

Conceptos por los que se cobra y se paga: transporte, asistencia, equipo, postproducción, fotos, video, espacio... Es una tabla (no columnas fijas) para poder agregar conceptos nuevos (p. ej. impresión/obra) sin cambiar el modelo.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(20) | no | único |
| nombre | varchar(80) | no |  |
| orden | smallint | no | defecto 0 |
| activo | boolean | no | defecto True |

#### `catalogos_cuentabancaria` (CuentaBancaria)

Cuenta donde entra o de donde sale el dinero (hoy: BC y RAPPI).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(20) | no | único |
| nombre | varchar(80) | no |  |
| entidad | varchar(80) | no |  |
| activo | boolean | no | defecto True |

#### `catalogos_parametrotributario` (ParametroTributario)

Porcentajes con vigencia (IVA, retención en la fuente, ReteICA).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(10) | no | valores: IVA, RTE_FTE, RTE_ICA, RF_SERV_D, RF_SERV_ND |
| porcentaje | numeric(7, 5) | no | 0.19 = 19 % |
| base_minima | numeric(14, 2) | sí | Base mínima a partir de la cual aplica. Vacío = sin confirmar. |
| vigente_desde | date | no |  |
| vigente_hasta | date | sí |  |
| notas | text | no |  |

Restricciones: `parametro_codigo_vigencia_unico`, `parametro_porcentaje_rango`

#### `terceros_cliente` (Cliente)

Quien contrata el trabajo (p. ej. FUSION). La marca o proyecto del cliente (p. ej. ARTURO CALLE) es la 'referencia' y va en la cotización/proyecto.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| nombre | varchar(150) | no |  |
| razon_social | varchar(200) | no |  |
| tipo_documento | varchar(3) | no | valores: NIT, CC, CE, PA |
| numero_documento | varchar(20) | no |  |
| digito_verificacion | varchar(1) | no |  |
| dias_pago | smallint | sí | Plazo habitual de pago. Vacío = usar el plazo por defecto. |
| email | varchar(254) | no |  |
| telefono | varchar(30) | no |  |
| notas | text | no |  |
| activo | boolean | no | defecto True |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |

Restricciones: `cliente_nombre_unico_ci`, `cliente_documento_unico`

#### `terceros_contactocliente` (ContactoCliente)

Persona de contacto del cliente (campo CONTACTO de la cotización).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| cliente_id | FK → terceros_cliente | no |  |
| nombre | varchar(150) | no |  |
| cargo | varchar(100) | no |  |
| email | varchar(254) | no |  |
| telefono | varchar(30) | no |  |
| activo | boolean | no | defecto True |

#### `terceros_proveedor` (Proveedor)

Persona o empresa que presta servicios o equipos para los proyectos.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| nombre | varchar(150) | no |  |
| tipo_documento | varchar(3) | no | valores: NIT, CC, CE, PA |
| numero_documento | varchar(20) | no |  |
| digito_verificacion | varchar(1) | no |  |
| condicion_pago | varchar(20) | no | valores: DIAS_CREDITO, MENSUAL, CONTRA_PAGO_CLIENTE |
| dias_credito | smallint | sí | Se llena a mano por ahora (acordado en la reunión). |
| notas | text | no |  |
| activo | boolean | no | defecto True |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |
| categorias | M:N → catalogos_categoriaconcepto | — | Conceptos que suele prestar (asistencia, transporte...). |

Restricciones: `proveedor_nombre_unico_ci`, `proveedor_documento_unico`

#### `terceros_proveedordatossensibles` (ProveedorDatosSensibles)

Datos personales y bancarios del proveedor (formulario de Proveedores.xlsx).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| proveedor_id | FK → terceros_proveedor | no | único |
| email | varchar(254) | no |  |
| telefono | varchar(30) | no |  |
| direccion | varchar(200) | no |  |
| fecha_nacimiento | date | sí |  |
| banco | varchar(80) | no |  |
| tipo_cuenta | varchar(30) | no |  |
| numero_cuenta | varchar(40) | no |  |
| arl | varchar(80) | no |  |
| eps | varchar(80) | no |  |
| archivo_rut | varchar(100) | no |  |
| archivo_documento | varchar(100) | no |  |

#### `cotizaciones_cotizacion` (Cotizacion)

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| numero | varchar(30) | no | Consecutivo. Formato por confirmar (ver DECISIONS.md). |
| fecha | date | no |  |
| cliente_id | FK → terceros_cliente | no |  |
| contacto_id | FK → terceros_contactocliente | sí |  |
| referencia | varchar(150) | no | Marca/proyecto del cliente (REFF). |
| trabajo | varchar(200) | no | JOB: p. ej. 'Fotos set estudio'. |
| territorio | varchar(80) | no |  |
| tiempo | varchar(80) | no |  |
| medios | varchar(80) | no |  |
| concepto_general | varchar(200) | no |  |
| estado | varchar(12) | no | valores: BORRADOR, ENVIADA, APROBADA, RECHAZADA, ANULADA, REEMPLAZADA; defecto Cotizacion.Estado.BORRADOR |
| version | smallint | no | defecto 1 |
| version_anterior_id | FK → cotizaciones_cotizacion | sí | Cotización aprobada que esta versión ajusta (D-32). Al aprobar esta, aquella queda reemplazada. |
| validez_dias | smallint | no | defecto 30 |
| plazo_pago_dias | smallint | no | defecto 30 |
| sumar_retenciones | boolean | no | defecto False; Cuando el cliente pide 'súmele las retenciones para que llegue el neto'. |
| pct_iva | numeric(7, 5) | no |  |
| pct_rte_fte | numeric(7, 5) | no |  |
| pct_rte_ica | numeric(7, 5) | no |  |
| subtotal | numeric(14, 2) | no | defecto 0 |
| valor_rte_fte | numeric(14, 2) | no | defecto 0 |
| valor_rte_ica | numeric(14, 2) | no | defecto 0 |
| total_antes_iva | numeric(14, 2) | no | defecto 0 |
| valor_iva | numeric(14, 2) | no | defecto 0 |
| total | numeric(14, 2) | no | defecto 0 |
| fecha_aprobacion | date | sí |  |
| condiciones | text | no | Jornada, horas extra, día de viaje, etc. |
| notas | text | no |  |

Restricciones: `cotizacion_numero_unico_por_empresa`, `cotizacion_subtotal_no_negativo`, `cotizacion_aprobada_tiene_fecha`

Índices adicionales: (empresa, estado, fecha)

#### `cotizaciones_cotizacionitem` (CotizacionItem)

Línea de la cotización. Incluye el lado de costo (quién pone el equipo o servicio y cuánto cuesta), que hoy vive en la hoja INVENTARIO de cada cotización.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| cotizacion_id | FK → cotizaciones_cotizacion | no |  |
| orden | smallint | no | defecto 0 |
| categoria_id | FK → catalogos_categoriaconcepto | no |  |
| descripcion | varchar(200) | no |  |
| cantidad | numeric(8, 2) | no | defecto 1 |
| dias | numeric(6, 2) | no | defecto 1; Duración en días. Informativo: no multiplica el valor. |
| dias_viaje | numeric(6, 2) | no | defecto 0; Días de viaje: cada uno se cobra al 50 % de la tarifa (D-31). |
| valor_unitario | numeric(14, 2) | no |  |
| valor_total | numeric(14, 2) | no | defecto 0 |
| fuente | varchar(10) | no | valores: PROPIO, PROVEEDOR |
| proveedor_id | FK → terceros_proveedor | sí |  |
| costo_unitario_estimado | numeric(14, 2) | sí |  |
| notas | varchar(200) | no | Accesorios: cables, trípodes... |

Restricciones: `item_cantidad_positiva`, `item_unitario_no_negativo`, `item_proveedor_si_fuente_proveedor`

#### `proyectos_proyecto` (Proyecto)

Trabajo aprobado que se va a hacer o ya se hizo. Nace de una cotización aprobada, o se crea directo (p. ej. trabajos importados del Excel).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| cliente_id | FK → terceros_cliente | no |  |
| cotizacion_id | FK → cotizaciones_cotizacion | sí | único |
| referencia | varchar(150) | no |  |
| descripcion | varchar(250) | no |  |
| estado | varchar(10) | no | valores: PROGRAMADO, EN_CURSO, REALIZADO, CANCELADO; defecto Proyecto.Estado.PROGRAMADO |
| fecha_inicio | date | sí |  |
| fecha_fin | date | sí |  |
| anio | smallint | no | Año del trabajo (para filtros y para datos sin día). |
| mes | smallint | no |  |
| valor_neto | numeric(14, 2) | no | defecto 0; Valor antes de IVA (VT NETO). |
| dias_texto_origen | varchar(60) | no | Texto original del Excel. |
| origen_importacion | varchar(120) | no | archivo|hoja|fila |
| notas | text | no |  |

Restricciones: `proyecto_mes_valido`, `proyecto_valor_no_negativo`, `proyecto_fechas_ordenadas`

Índices adicionales: (empresa, anio, mes); (cliente, anio, mes); (estado)

#### `proyectos_proyectodesglose` (ProyectoDesglose)

Cuánto del valor del proyecto corresponde a cada concepto (columnas TRANSP, ASIST, EQPO, POST PRO, FOTOS, VIDEO del Excel).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| proyecto_id | FK → proyectos_proyecto | no |  |
| categoria_id | FK → catalogos_categoriaconcepto | no |  |
| valor | numeric(14, 2) | no |  |

Restricciones: `desglose_categoria_unica`, `desglose_valor_no_negativo`

#### `proyectos_programacion` (Programacion)

Día agendado de un proyecto (reemplaza el registro en Google Calendar).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| proyecto_id | FK → proyectos_proyecto | no |  |
| fecha | date | no |  |
| hora_inicio | time | sí |  |
| hora_fin | time | sí |  |
| descripcion | varchar(200) | no | Asistencia, equipo, transporte... |
| lugar | varchar(150) | no | defecto ''; Dónde es: estudio, dirección, ciudad. |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = se quitó del calendario (no se borra). |

Índices adicionales: (fecha)

#### `costos_costoproyecto` (CostoProyecto)

Lo que se le debe a un proveedor por un proyecto, por concepto. Una fila del Excel con desglose en varias categorías se guarda como varias filas.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| proyecto_id | FK → proyectos_proyecto | sí | Vacío solo en datos importados que no se pudieron enlazar. |
| empresa_id | FK → core_empresa | no | La que paga (B-5): por defecto la del proyecto; ZËO paga costos de trabajos de JB (D-13). |
| proveedor_id | FK → terceros_proveedor | no |  |
| categoria_id | FK → catalogos_categoriaconcepto | no |  |
| descripcion | varchar(200) | no |  |
| valor | numeric(14, 2) | no |  |
| fecha | date | no | Fecha del servicio; base para calcular el vencimiento. |
| numero_documento | varchar(40) | no | Cuenta de cobro o factura. |
| notas | text | no |  |
| origen_importacion | varchar(120) | no |  |
| activo | boolean | no | defecto True; False = anulado (registrado por error). No se borra. |

Restricciones: `costo_valor_no_negativo`

Índices adicionales: (proveedor, fecha); (empresa, fecha)

#### `costos_pagoproveedor` (PagoProveedor)

Un pago hecho a un proveedor. Puede cubrir varios costos (consolidado mensual).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| proveedor_id | FK → terceros_proveedor | no |  |
| fecha | date | no |  |
| valor | numeric(14, 2) | no |  |
| cuenta_id | FK → catalogos_cuentabancaria | sí |  |
| referencia | varchar(80) | no |  |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = anulado: sus aplicaciones dejan de contar y los saldos vuelven. |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |

Restricciones: `pago_prov_valor_positivo`

#### `costos_pagoproveedoraplicacion` (PagoProveedorAplicacion)

Cuánto de un pago se aplica a cada costo, con las retenciones que ZËO le practicó al proveedor (B-4, A-08). Saldo del costo = valor − Σ(valor aplicado + retenciones). Las retenciones no son dinero que salió.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| pago_id | FK → costos_pagoproveedor | no |  |
| costo_id | FK → costos_costoproyecto | no |  |
| valor | numeric(14, 2) | no | Dinero que salió por este costo. |
| retencion_fuente | numeric(14, 2) | no | defecto 0 |
| retencion_ica | numeric(14, 2) | no | defecto 0 |

Restricciones: `aplicacion_pago_costo_unica`, `aplicacion_prov_valor_positivo`, `aplicacion_prov_retenciones_no_negativas`

#### `facturacion_documentocobro` (DocumentoCobro)

La fecha de emisión es la 'fecha de radicado' del Excel. La factura se emite en la DIAN; aquí solo se registra (número y, a futuro, CUFE).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| proyecto_id | FK → proyectos_proyecto | no |  |
| tipo | varchar(12) | no | valores: FACTURA, CUENTA_COBRO |
| numero | varchar(30) | no | Normalizado: ZEO124, CC005. |
| estado | varchar(8) | no | valores: EMITIDO, ANULADO; defecto DocumentoCobro.Estado.EMITIDO |
| fecha_emision | date | no |  |
| dias_pago | smallint | no | Copia del plazo al emitir. |
| fecha_vencimiento | date | no |  |
| subtotal | numeric(14, 2) | no |  |
| valor_iva | numeric(14, 2) | no | defecto 0 |
| total | numeric(14, 2) | no |  |
| rte_fte_esperada | numeric(14, 2) | no | defecto 0 |
| rte_ica_esperada | numeric(14, 2) | no | defecto 0 |
| cufe | varchar(120) | no | Código único de la factura electrónica (se lee del XML de la DIAN, E5-3). |
| notas | text | no |  |
| origen_importacion | varchar(120) | no |  |
| reemplazado_por_id | FK → facturacion_documentocobro | sí | Solo en anulados: el documento que lo reemplazó (p. ej. una factura anulada y emitida de nuevo). |

Restricciones: `factura_numero_unico`, `documento_cufe_unico`, `solo_anulado_tiene_reemplazo`, `documento_no_se_reemplaza_a_si_mismo`, `documento_total_cuadra`, `documento_valores_no_negativos`, `documento_vencimiento_posterior`

Índices adicionales: (empresa, fecha_emision); (fecha_vencimiento); (empresa, tipo, numero)

#### `facturacion_documentocobroproyecto` (DocumentoCobroProyecto)

Qué parte del documento corresponde a cada proyecto (D-26).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| documento_id | FK → facturacion_documentocobro | no |  |
| proyecto_id | FK → proyectos_proyecto | no |  |
| valor | numeric(14, 2) | no | Parte del subtotal (antes de IVA) que es de este proyecto. |

Restricciones: `reparto_proyecto_unico`, `reparto_valor_positivo`

#### `recaudos_recaudo` (Recaudo)

Un pago de un cliente. Puede cubrir varios documentos (p. ej. ZEO89,90,91,92).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| cliente_id | FK → terceros_cliente | no |  |
| fecha | date | no |  |
| valor_recibido | numeric(14, 2) | no |  |
| medio | varchar(8) | no | valores: BANCO, EFECTIVO, CANJE; defecto Recaudo.Medio.BANCO |
| cuenta_id | FK → catalogos_cuentabancaria | sí |  |
| referencia | varchar(80) | no |  |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = anulado: sus aplicaciones dejan de contar y los saldos vuelven. |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |

Restricciones: `recaudo_valor_positivo`

Índices adicionales: (empresa, fecha)

#### `recaudos_recaudoaplicacion` (RecaudoAplicacion)

Parte de un recaudo aplicada a un documento, con las retenciones que el cliente descontó. Saldo del documento = total − Σ(aplicado + retenciones + otras).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| recaudo_id | FK → recaudos_recaudo | no |  |
| documento_id | FK → facturacion_documentocobro | sí |  |
| proyecto_id | FK → proyectos_proyecto | sí | Solo para trabajos cobrados sin documento (efectivo sin factura o canje). |
| valor_aplicado | numeric(14, 2) | no | Dinero que entró por este documento o trabajo. |
| retencion_fuente | numeric(14, 2) | no | defecto 0 |
| retencion_ica | numeric(14, 2) | no | defecto 0 |
| otras_deducciones | numeric(14, 2) | no | defecto 0 |

Restricciones: `aplicacion_recaudo_documento_unica`, `aplicacion_recaudo_proyecto_unica`, `aplicacion_documento_o_proyecto`, `aplicacion_recaudo_no_negativa`

#### `egresos_categoriaegreso` (CategoriaEgreso)

Para qué salió el dinero: impuestos, nómina, arriendo, servicios… Es una tabla para poder agregar categorías sin cambiar el modelo. `es_gasto_fijo` marca las que se planean cada mes (E10-2).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(20) | no | único |
| nombre | varchar(80) | no |  |
| descripcion | varchar(200) | no | Ayuda para elegirla, en palabras sencillas. |
| es_gasto_fijo | boolean | no | defecto False; Se planea cada mes (gastos fijos, E10-2). |
| orden | smallint | no | defecto 0 |
| activo | boolean | no | defecto True |

#### `egresos_gastofijo` (GastoFijo)

Un gasto que se repite cada mes (hoja GASTOS FIJOS MES): arriendo de la oficina, internet de la sede 2…

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| categoria_id | FK → egresos_categoriaegreso | no |  |
| concepto | varchar(120) | no | Nombre del gasto, p. ej. «Internet sede 2». |
| valor | numeric(14, 2) | no | Valor que se espera pagar cada mes. |
| dia_pago | smallint | sí | Día del mes en que se suele pagar (1 a 31). Vacío = sin día fijo. |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = ya no se paga. No se borra. |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |

Restricciones: `gasto_fijo_concepto_unico_por_empresa`, `gasto_fijo_valor_no_negativo`, `gasto_fijo_dia_pago_rango`

#### `egresos_gastofijomes` (GastoFijoMes)

Lo planeado de un gasto fijo en un mes (`periodo` = primer día del mes). Lo pagado sale de los egresos asociados al gasto fijo con fecha en ese mes: se calcula, no se guarda.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| gasto_fijo_id | FK → egresos_gastofijo | no |  |
| periodo | date | no | Primer día del mes. |
| valor_planeado | numeric(14, 2) | no |  |
| origen_importacion | varchar(120) | no | archivo|hoja|fila|columna. |

Restricciones: `gasto_fijo_mes_unico`, `gasto_fijo_mes_valor_no_negativo`, `gasto_fijo_mes_primer_dia`

#### `egresos_facturaegreso` (FacturaEgreso)

Factura de un proveedor por algo que no es de un trabajo (arriendo, software, servicios…): lo que se le debe (T-56, P-89 opción B). Normalmente se carga del XML de la DIAN.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| proveedor_id | FK → terceros_proveedor | no |  |
| categoria_id | FK → egresos_categoriaegreso | no |  |
| numero | varchar(40) | no | Número de la factura del proveedor (con su prefijo). |
| cufe | varchar(128) | no | Código único de la factura electrónica. |
| fecha_emision | date | no |  |
| fecha_vencimiento | date | no |  |
| subtotal | numeric(14, 2) | no | Valor antes de IVA. |
| iva | numeric(14, 2) | no | defecto 0 |
| total | numeric(14, 2) | no | Lo que se le debe al proveedor (el total de la factura). |
| concepto | varchar(200) | no | Qué se compró, p. ej. «Licencia de software de octubre». |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = anulada (registrada por error). No se borra. |

Restricciones: `factura_egreso_total_positivo`, `factura_egreso_valores_no_negativos`, `factura_egreso_cufe_unico`, `factura_egreso_numero_unico`

Índices adicionales: (empresa, fecha_vencimiento)

#### `egresos_egreso` (Egreso)

Dinero que salió de una empresa por algo que no es un costo de un trabajo (hoja EGRESOS MES).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| fecha | date | no |  |
| categoria_id | FK → egresos_categoriaegreso | no |  |
| concepto | varchar(200) | no | Qué se pagó, p. ej. «Arriendo oficina de marzo». |
| valor | numeric(14, 2) | no |  |
| cuenta_id | FK → catalogos_cuentabancaria | sí | De dónde salió. Vacío = otro medio (efectivo, tarjeta…). |
| proveedor_id | FK → terceros_proveedor | sí |  |
| beneficiario | varchar(150) | no | A quién se le pagó, si no es un proveedor. |
| gasto_fijo_id | FK → egresos_gastofijo | sí | El gasto fijo que paga (E10-2): suma a lo pagado de ese gasto en el mes de la fecha. |
| factura_id | FK → egresos_facturaegreso | sí | La factura por pagar que este egreso paga (T-56). |
| retencion | numeric(14, 2) | no | defecto 0; Retención que ZËO le practicó al proveedor al pagar la factura: baja el saldo de la factura, pero no es dinero que salió (como B-4 en costos). |
| referencia | varchar(80) | no |  |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = anulado (registrado por error). No se borra. |
| origen_importacion | varchar(120) | no | archivo|hoja|fila (A-01, B-1). |

Restricciones: `egreso_valor_positivo`, `egreso_retencion_no_negativa`

Índices adicionales: (empresa, fecha); (categoria, fecha)

#### `tributario_perfiltributario` (PerfilTributario)

Cómo es tributariamente una empresa (lo que dice su RUT). Lo demás se reutiliza de `core.Empresa`: nombre, persona natural o jurídica, NIT, dígito de verificación y si es responsable de IVA (eso lo usa la facturación).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no | único |
| regimen | varchar(10) | no | valores: ORDINARIO, SIMPLE; defecto PerfilTributario.Regimen.ORDINARIO |
| gran_contribuyente | boolean | no | defecto False |
| periodicidad_iva | varchar(13) | no | valores: BIMESTRAL, CUATRIMESTRAL; Art. 600 E.T.: bimestral con ingresos del año anterior ≥ 92.000 UVT; si no, cuatrimestral. |
| agente_retenedor | boolean | no | defecto False; RUT responsabilidad 07: declara el formulario 350. |
| autorretenedor | boolean | no | defecto False; Autorretención especial de renta (art. 114-1 E.T.). |
| responsable_ica | boolean | no | defecto False |
| municipio_ica | varchar(80) | no | Municipio donde declara ICA. |
| actividad_economica | varchar(6) | no | Código CIIU principal del RUT. |
| periodicidad_ica | varchar(9) | no | valores: BIMESTRAL, ANUAL |
| agente_reteica | boolean | no | defecto False; Agente de retención de ICA en su municipio. |
| responsable_inc | boolean | no | defecto False; Impuesto al consumo (restaurantes, bares…). |
| responsabilidades_rut | jsonb | no | Códigos de la casilla 53 del RUT, p. ej. ["05", "07", "48"]. |
| fecha_rut | date | sí | Fecha del RUT del que se tomaron los datos. |
| campos_por_validar | jsonb | no |  |
| notas | text | no |  |

#### `tributario_accesotributario` (AccesoTributario)

Qué empresas puede ver un usuario en el control tributario. El Administrador ve todas; cualquier otro usuario solo las que tenga aquí (además del permiso del módulo). Sin filas = no ve ninguna (seguro por defecto).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| usuario_id | FK → core_usuario | no |  |
| empresa_id | FK → core_empresa | no |  |

Restricciones: `acceso_tributario_unico`

#### `tributario_reglatributaria` (ReglaTributaria)

Motor de reglas (una fila = una regla con vigencia y fuente). Los cálculos del módulo nunca escriben tarifas: las piden a `reglas.py`. El IVA general y las retenciones que ya usa la plataforma siguen en `catalogos.ParametroTributario` (una sola fuente): `reglas.py` los lee de allá.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(40) | no | Identificador estable, p. ej. UVT, RETEIVA_GENERAL. |
| nombre | varchar(150) | no |  |
| impuesto | varchar(14) | no | valores: IVA, RETEFUENTE, RETEIVA, RENTA, AUTORRETENCION, ICA, RETEICA, INC, RST, GENERAL |
| concepto | varchar(40) | no | Concepto o actividad (CIIU) a la que aplica. |
| jurisdiccion | varchar(40) | no | Municipio; vacío = nacional. |
| tipo_contribuyente | varchar(10) | no | JURIDICA, NATURAL o vacío (todos). |
| unidad | varchar(10) | no | valores: PORCENTAJE, PESOS, UVT |
| valor | numeric(16, 6) | no | Tarifa (fracción), pesos o UVT. |
| base_minima_uvt | numeric(10, 2) | sí |  |
| condiciones | jsonb | no |  |
| vigente_desde | date | no |  |
| vigente_hasta | date | sí |  |
| fuente_normativa | varchar(300) | no |  |
| url_fuente | varchar(300) | no |  |
| estado | varchar(11) | no | valores: VERIFICADA, POR_VALIDAR, DEROGADA; defecto EstadoRegla.POR_VALIDAR |
| version | smallint | no | defecto 1 |
| fecha_revision | date | no | Cuándo se revisó la fuente por última vez. |
| notas | text | no |  |

Restricciones: `regla_tributaria_unica`, `regla_valor_no_negativo`, `regla_vigencia_ordenada`

#### `tributario_vencimientooficial` (VencimientoOficial)

Una fecha del calendario oficial (DIAN o municipio): impuesto, periodo, dígitos del NIT y fecha límite.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| impuesto | varchar(14) | no | valores: IVA, RETEFUENTE, RETEIVA, RENTA, AUTORRETENCION, ICA, RETEICA, INC, RST, GENERAL |
| periodicidad | varchar(13) | no | valores: MENSUAL, BIMESTRAL, CUATRIMESTRAL, ANUAL |
| tipo_contribuyente | varchar(10) | no | JURIDICA, NATURAL, GRAN o vacío. |
| jurisdiccion | varchar(40) | no | Vacío = nacional (DIAN). |
| periodo_inicio | date | no |  |
| periodo_fin | date | no |  |
| cuota | smallint | no | defecto 1; Renta: 1 = declaración o primera cuota. |
| descripcion_cuota | varchar(60) | no |  |
| digitos | varchar(5) | no |  |
| fecha_limite | date | no |  |
| fuente | varchar(300) | no |  |
| url_fuente | varchar(300) | no |  |
| estado | varchar(11) | no | valores: VERIFICADA, POR_VALIDAR, DEROGADA; defecto EstadoRegla.POR_VALIDAR |

Restricciones: `vencimiento_oficial_unico`, `vencimiento_periodo_ordenado`

#### `tributario_obligaciontributaria` (ObligacionTributaria)

Una declaración o pago que la empresa debe hacer (IVA de marzo-abril, retención de octubre…).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| impuesto | varchar(14) | no | valores: IVA, RETEFUENTE, RETEIVA, RENTA, AUTORRETENCION, ICA, RETEICA, INC, RST, GENERAL |
| periodicidad | varchar(13) | no | valores: MENSUAL, BIMESTRAL, CUATRIMESTRAL, ANUAL |
| periodo_inicio | date | no |  |
| periodo_fin | date | no |  |
| cuota | smallint | no | defecto 1 |
| nombre | varchar(120) | no |  |
| fecha_vencimiento | date | sí | Vacío = sin fecha conocida. |
| origen | varchar(10) | no | valores: CALENDARIO, MANUAL; defecto ObligacionTributaria.Origen.CALENDARIO |
| vencimiento_oficial_id | FK → tributario_vencimientooficial | sí |  |
| estado | varchar(13) | no | valores: PENDIENTE, DECLARADA, POR_VERIFICAR; defecto ObligacionTributaria.Estado.PENDIENTE |
| valor_declarado | numeric(14, 2) | sí |  |
| fecha_presentacion | date | sí |  |
| numero_formulario | varchar(40) | no |  |
| ajuste | numeric(14, 2) | no | defecto 0; Ajustes que la plataforma no conoce (saldo a favor anterior, sanciones…). Suma o resta. |
| nota_ajuste | varchar(200) | no |  |
| calculo_al_declarar | jsonb | sí |  |
| notas | text | no |  |
| activo | boolean | no | defecto True; False = anulada (registrada por error). No se borra. |

Restricciones: `obligacion_unica_por_periodo`, `obligacion_periodo_ordenado`, `obligacion_declarado_no_negativo`

Índices adicionales: (empresa, fecha_vencimiento)

#### `tributario_reservatributaria` (ReservaTributaria)

Un «sobre» de dinero apartado para impuestos (IVA, retenciones, renta, ICA u otro).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| tipo | varchar(11) | no | valores: IVA, RETENCIONES, RENTA, ICA, OTRA |
| nombre | varchar(80) | no |  |
| cuenta_id | FK → catalogos_cuentabancaria | sí |  |
| notas | text | no |  |
| activo | boolean | no | defecto True |

Restricciones: `reserva_unica_por_impuesto`

#### `tributario_movimientoreserva` (MovimientoReserva)

Entrada o salida de una reserva. Entradas: APARTADO (anotado, sin soporte bancario) y TRANSFERENCIA (con referencia). Salidas: RETIRO y PAGO_IMPUESTO. Nada se borra: un movimiento errado se anula con su motivo.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| reserva_id | FK → tributario_reservatributaria | no |  |
| fecha | date | no |  |
| tipo | varchar(13) | no | valores: APARTADO, TRANSFERENCIA, RETIRO, PAGO_IMPUESTO |
| valor | numeric(14, 2) | no |  |
| descripcion | varchar(200) | no |  |
| referencia | varchar(80) | no |  |
| activo | boolean | no | defecto True |
| motivo_anulacion | varchar(200) | no |  |

Restricciones: `movimiento_reserva_valor_positivo`, `transferencia_con_referencia`

#### `tributario_pagoobligacion` (PagoObligacion)

Un pago de una obligación (puede haber varios: cuotas). Puede salir de una reserva (crea su movimiento) y enlazarse con el egreso de la categoría «Impuestos» que ya se registró en Egresos, para no registrarlo dos veces.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| obligacion_id | FK → tributario_obligaciontributaria | no |  |
| fecha | date | no |  |
| valor | numeric(14, 2) | no |  |
| referencia | varchar(80) | no |  |
| egreso_id | FK → egresos_egreso | sí | único |
| movimiento_reserva_id | FK → tributario_movimientoreserva | sí | único |
| activo | boolean | no | defecto True |

Restricciones: `pago_obligacion_positivo`

#### `tributario_revisionivacompra` (RevisionIvaCompra)

Si el IVA de una factura de compra (Egresos) se puede descontar. Sin revisión, la plataforma la clasifica sola (`calculos.estado_iva_compra`): potencialmente descontable si es electrónica (tiene CUFE) y tiene IVA; si no, pendiente. Solo lo VALIDADO resta en el IVA estimado por pagar.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| factura_id | FK → egresos_facturaegreso | no | único |
| estado | varchar(14) | no | valores: POTENCIAL, NO_DESCONTABLE, PENDIENTE, VALIDADO, RECHAZADO |
| periodo_descuento | date | sí | Primer día del periodo en que se descuenta (art. 496 E.T. permite periodos siguientes). Vacío = el de la factura. |
| motivo | varchar(300) | no |  |

#### `tributario_verificacionretencion` (VerificacionRetencion)

Verificación de las retenciones que un cliente le practicó a la empresa al pagarle (una aplicación de un recaudo). `retencion_iva`: la parte de «otras deducciones» que fue retención de IVA (antes no se separaba).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| aplicacion_id | FK → recaudos_recaudoaplicacion | no | único |
| estado | varchar(11) | no | valores: PENDIENTE, CERTIFICADO, VERIFICADA, RECHAZADA; defecto VerificacionRetencion.Estado.PENDIENTE |
| retencion_iva | numeric(14, 2) | no | defecto 0 |
| soporte | varchar(200) | no | Certificado o comprobante. |
| notas | varchar(300) | no |  |

Restricciones: `verificacion_reteiva_no_negativa`

#### `tributario_asignacionivarecaudo` (AsignacionIvaRecaudo)

Cómo se reparte el IVA en un pago parcial (D-28). Sin fila = proporcional.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| aplicacion_id | FK → recaudos_recaudoaplicacion | no | único |
| modo | varchar(12) | no | valores: PROPORCIONAL, IVA_PRIMERO, IVA_AL_FINAL |

#### `tributario_alertarevisada` (AlertaRevisada)

Una alerta que la persona marcó como revisada. La clave identifica la alerta (tipo, empresa, periodo y valor): si la cifra cambia, la alerta vuelve a aparecer; la misma alerta nunca se repite.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| usuario_id | FK → core_usuario | no |  |
| empresa_id | FK → core_empresa | no |  |
| clave | varchar(160) | no |  |

Restricciones: `alerta_revisada_unica`

#### `migracion_archivofuente` (ArchivoFuente)

Un Excel tal como llegó. Único por su sha256: un archivo actualizado (otro hash) es otro registro.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| codigo | varchar(20) | no | Código corto del tipo de libro: CG_ZEO, CG_JB. |
| nombre_original | varchar(255) | no |  |
| sha256 | varchar(64) | no | único |
| tamano | bigint | no |  |
| modificado_en | timestamp with time zone | sí | Fecha de modificación del archivo. |
| ruta_copia | varchar(500) | no | Copia exacta en data/originales/ (fuera de Git). |
| hojas | jsonb | no |  |

#### `migracion_filacruda` (FilaCruda)

Una fila con datos de una hoja. `celdas`: {"D": {"v": "2271047.69", "t": "n", "f": "=SUM(D3:D9)"}}.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| archivo_id | FK → migracion_archivofuente | no |  |
| hoja | varchar(100) | no |  |
| fila | integer | no |  |
| celdas | jsonb | no |  |
| hash_contenido | varchar(64) | no |  |

Restricciones: `fila_cruda_unica`

#### `migracion_lote` (Lote)

Una corrida del ETL: un staging completo generado desde la capa cruda + reglas + decisiones.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| estado | varchar(12) | no | valores: TRANSFORMADO, VALIDADO, CARGADO, FALLIDO, REVERTIDO; defecto Lote.Estado.TRANSFORMADO |
| fecha_corte | date | no | Antes de esta fecha un trabajo se importa como realizado (R-E1). |
| anio | smallint | no | defecto 2026; Año de los libros (D-17). |
| version_reglas | varchar(64) | no | Hash del código de reglas + decisiones vigentes. |
| conteos | jsonb | no |  |
| controles | jsonb | no |  |
| resultado_carga | jsonb | no | Último ensayo o carga: conteos, controles, errores. |
| ensayo_ok | boolean | no | defecto False; El último ensayo pasó las compuertas 2 a 4. |
| aprobado_por_id | FK → core_usuario | sí |  |
| aprobado_en | timestamp with time zone | sí |  |
| cargado_en | timestamp with time zone | sí |  |
| revertido_en | timestamp with time zone | sí |  |
| ruta_reporte | varchar(500) | no |  |
| error | text | no |  |
| archivos | M:N → migracion_archivofuente | — |  |

#### `migracion_registrostaging` (RegistroStaging)

Un registro de negocio PROPUESTO (un trabajo, un documento, un pago...), todavía fuera de la plataforma.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| lote_id | FK → migracion_lote | no |  |
| entidad | varchar(20) | no |  |
| clave_natural | varchar(200) | no |  |
| estado | varchar(12) | no | valores: VALIDO, REVISAR, BLOQUEADO, EXCLUIDO, SIN_DESTINO |
| datos | jsonb | no |  |
| originales | jsonb | no |  |
| motivos | jsonb | no |  |
| dependencias | jsonb | no | [[entidad, clave_natural], ...] |
| filas_origen | M:N → migracion_filacruda | — |  |

Restricciones: `staging_clave_unica`

Índices adicionales: (lote, entidad, estado)

#### `migracion_homologacion` (Homologacion)

Texto de un cliente o proveedor tal como aparece en el Excel → tercero de la plataforma.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| tipo | varchar(10) | no | valores: CLIENTE, PROVEEDOR |
| texto_normalizado | varchar(250) | no |  |
| texto_ejemplo | varchar(250) | no | Una forma en que aparece escrito. |
| destino_nombre | varchar(150) | no | Nombre del tercero en la plataforma. |
| referencia | varchar(150) | no | Clientes: marca o proyecto (R-T2). |
| destino_id | bigint | sí | Tercero que ya existía (R-T5). |
| estado | varchar(10) | no | valores: PROPUESTA, APROBADA, RECHAZADA; defecto Homologacion.Estado.PROPUESTA |
| regla | varchar(60) | no | Cómo se propuso. |
| apariciones | integer | no | defecto 0 |
| aprobado_por_id | FK → core_usuario | sí |  |
| aprobado_en | timestamp with time zone | sí |  |

Restricciones: `homologacion_texto_unico`, `homologacion_aprobada_con_fecha`

#### `migracion_decision` (Decision)

Decisión de una persona sobre un registro (clave natural) y un campo. Gana sobre las reglas (precedencia 1).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| clave_natural | varchar(200) | no |  |
| campo | varchar(60) | no |  |
| valor | jsonb | no |  |
| justificacion | text | no | Por qué; cite la pregunta P-xx o la decisión D-xx. |
| vigente | boolean | no | defecto True |

Restricciones: `decision_vigente_unica`

#### `migracion_declaracionretencion` (DeclaracionRetencion)

Retención en la fuente declarada en el formulario 350 de un mes (D-39, control C-16).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| periodo | date | no | Primer día del mes declarado. |
| concepto | varchar(12) | no | valores: SERVICIOS, HONORARIOS, OTROS; defecto DeclaracionRetencion.Concepto.SERVICIOS |
| valor | numeric(14, 2) | no |  |
| fuente | varchar(200) | no | De dónde sale: formulario 350 (número), certificado, correo. |

Restricciones: `declaracion_retencion_unica`, `declaracion_retencion_no_negativa`, `declaracion_retencion_primer_dia`

#### `migracion_vinculocarga` (VinculoCarga)

Qué objeto de la plataforma corresponde a cada registro (clave natural). Llave de la idempotencia (R-U5) y de la reversión: un objeto CREADO por un lote se puede borrar al revertir; uno que YA_EXISTIA, nunca.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| lote_id | FK → migracion_lote | no |  |
| entidad | varchar(20) | no |  |
| clave_natural | varchar(200) | no |  |
| content_type_id | FK → django_content_type | no |  |
| object_id | bigint | no |  |
| accion | varchar(10) | no | valores: CREADO, YA_EXISTIA |
| hash_datos | varchar(64) | no |  |
| revertido | boolean | no | defecto False |

Restricciones: `vinculo_activo_unico`

Índices adicionales: (content_type, object_id)

## 7. Tablas previstas para módulos posteriores (no creadas)

| Módulo | Tablas previstas | Se relaciona con |
|---|---|---|
| egresos (etapa 10, E10-3) | movimientos de tesorería (préstamos, aportes, traslados) | cuenta, empresa |
| inventario (etapa 12) | `inventario_equipo` (marca, modelo, serial, valor, estado), `inventario_asignacion` (equipo ↔ ítem de cotización/proyecto) | cotizacionitem, proyecto |
| DIAN | `dian_documentoelectronico` (CUFE, emisor, receptor, valores) para cruce | documentocobro, egresos |
| Tarifas de referencia | `catalogos_tarifareferencia` (hoja SERVICIOS y VALORESB.DATOS) | categoría, proveedor |
