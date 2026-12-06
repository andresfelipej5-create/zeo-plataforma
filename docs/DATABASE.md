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
9. **Trazabilidad con el Excel**: `origen_importacion` ("archivo|hoja|fila") en proyectos, costos y documentos.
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
  catalogos_categoriaconcepto ||--o{ cotizaciones_cotizacionitem : clasifica
  terceros_proveedor |o--o{ cotizaciones_cotizacionitem : "suministra (costo estimado)"

  proyectos_proyecto ||--o{ proyectos_proyectodesglose : "se desglosa"
  proyectos_proyecto ||--o{ proyectos_programacion : "se agenda"
  proyectos_proyecto ||--o{ costos_costoproyecto : genera
  proyectos_proyecto ||--o{ facturacion_documentocobro : "se cobra con"

  terceros_proveedor ||--o{ costos_costoproyecto : cobra
  terceros_proveedor ||--o{ costos_pagoproveedor : recibe
  terceros_proveedor ||--o| terceros_proveedordatossensibles : "datos privados"
  costos_pagoproveedor ||--|{ costos_pagoproveedoraplicacion : "se aplica a"
  costos_costoproyecto ||--o{ costos_pagoproveedoraplicacion : "se paga con"

  recaudos_recaudo ||--|{ recaudos_recaudoaplicacion : "se aplica a"
  facturacion_documentocobro ||--o{ recaudos_recaudoaplicacion : "se paga con"
  catalogos_cuentabancaria ||--o{ recaudos_recaudo : "entra a"
  catalogos_cuentabancaria |o--o{ costos_pagoproveedor : "sale de"
```

## 3. Reglas de negocio en la base y en los servicios

| Regla | Dónde se garantiza |
|---|---|
| Nombre de cliente/proveedor único sin importar mayúsculas | `UNIQUE(UPPER(nombre))` |
| Documento de identidad único si se registra | `UNIQUE(tipo_documento, numero_documento) WHERE numero_documento <> ''` |
| Consecutivo de cotización único por empresa | `UNIQUE(empresa_id, numero)` |
| Número de documento de cobro único por empresa y tipo | `UNIQUE(empresa_id, tipo, numero)` |
| Total del documento = subtotal + IVA | `CHECK documento_total_cuadra` |
| Vencimiento ≥ emisión | `CHECK documento_vencimiento_posterior` |
| Montos no negativos; pagos y aplicaciones > 0 | `CHECK` en cada tabla |
| Cotización aprobada tiene fecha de aprobación | `CHECK cotizacion_aprobada_tiene_fecha` |
| Ítem con fuente PROVEEDOR tiene proveedor | `CHECK item_proveedor_si_fuente_proveedor` |
| Mes 1–12; fecha fin ≥ inicio en proyectos | `CHECK` |
| Una categoría por proyecto en el desglose | `UNIQUE(proyecto_id, categoria_id)` |
| Empresa sin IVA (JB) → IVA = 0 en sus documentos | **Servicio** (`facturacion/services.py`, etapa 5) |
| Tipo de documento según empresa (ZËO factura, JB cuenta de cobro) | **Servicio** (etapa 5). Confirmar P-24 |
| Aplicado a un documento no puede superar su saldo | **Servicio** con `SELECT … FOR UPDATE` (etapa 6) |
| Aplicado de un pago a proveedor no supera el saldo del costo ni el valor del pago | **Servicio** (etapa 4) |
| Empresa del documento = empresa del proyecto; cliente del recaudo = cliente de los documentos | **Servicio** |
| Retenciones sugeridas = % vigente × subtotal (si supera base mínima) | **Servicio**. Base mínima P-07 |

Reglas que cruzan tablas van en servicios (`apps/<modulo>/services.py`) dentro de una transacción, con pruebas.

## 4. Cálculos derivados (no se almacenan)

```text
saldo_documento   = total − Σ(valor_aplicado + retencion_fuente + retencion_ica + otras_deducciones)
dias_vencido      = hoy − fecha_vencimiento   (si saldo > 0)
saldo_costo       = valor − Σ aplicaciones de pagos a proveedor
vencimiento_costo = fecha + proveedor.dias_credito   (sin días de crédito → sin alerta)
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
| catalogos_parametrotributario | IVA 0,19; RTE_FTE 0,04; RTE_ICA 0,00966 (desde 2026-01-01, base mínima sin definir) | Cotización |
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
| codigo | varchar(10) | no | valores: IVA, RTE_FTE, RTE_ICA |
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
| estado | varchar(10) | no | valores: BORRADOR, ENVIADA, APROBADA, RECHAZADA, ANULADA; defecto Cotizacion.Estado.BORRADOR |
| version | smallint | no | defecto 1 |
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
| dias | numeric(6, 2) | no | defecto 1 |
| dias_viaje | numeric(6, 2) | no | defecto 0; Días de viaje, cobrados al 50 % de la tarifa. |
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
| estado | varchar(10) | no | valores: PROGRAMADO, REALIZADO, CANCELADO; defecto Proyecto.Estado.PROGRAMADO |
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
| notas | text | no |  |

Índices adicionales: (fecha)

#### `costos_costoproyecto` (CostoProyecto)

Lo que se le debe a un proveedor por un proyecto, por concepto. Una fila del Excel con desglose en varias categorías se guarda como varias filas.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| proyecto_id | FK → proyectos_proyecto | sí | Vacío solo en datos importados que no se pudieron enlazar. |
| empresa_id | FK → core_empresa | no |  |
| proveedor_id | FK → terceros_proveedor | no |  |
| categoria_id | FK → catalogos_categoriaconcepto | no |  |
| descripcion | varchar(200) | no |  |
| valor | numeric(14, 2) | no |  |
| fecha | date | no | Fecha del servicio; base para calcular el vencimiento. |
| numero_documento | varchar(40) | no | Cuenta de cobro o factura. |
| notas | text | no |  |
| origen_importacion | varchar(120) | no |  |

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

Restricciones: `pago_prov_valor_positivo`

#### `costos_pagoproveedoraplicacion` (PagoProveedorAplicacion)

Cuánto de un pago se aplica a cada costo. Saldo del costo = valor − Σ aplicaciones.

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| pago_id | FK → costos_pagoproveedor | no |  |
| costo_id | FK → costos_costoproyecto | no |  |
| valor | numeric(14, 2) | no |  |

Restricciones: `aplicacion_pago_costo_unica`, `aplicacion_prov_valor_positivo`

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
| cufe | varchar(120) | no | Código único de factura electrónica (futuro). |
| notas | text | no |  |
| origen_importacion | varchar(120) | no |  |

Restricciones: `documento_numero_unico`, `documento_total_cuadra`, `documento_valores_no_negativos`, `documento_vencimiento_posterior`

Índices adicionales: (empresa, fecha_emision); (fecha_vencimiento)

#### `recaudos_recaudo` (Recaudo)

Un ingreso al banco. Puede pagar varios documentos (p. ej. ZEO89,90,91,92).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| empresa_id | FK → core_empresa | no |  |
| cliente_id | FK → terceros_cliente | no |  |
| fecha | date | no |  |
| valor_recibido | numeric(14, 2) | no |  |
| cuenta_id | FK → catalogos_cuentabancaria | no |  |
| notas | text | no |  |

Restricciones: `recaudo_valor_positivo`

Índices adicionales: (empresa, fecha)

#### `recaudos_recaudoaplicacion` (RecaudoAplicacion)

Parte de un recaudo aplicada a un documento, con las retenciones que el cliente descontó. Saldo del documento = total − Σ(aplicado + retenciones + otras).

| Campo | Tipo | Nulo | Descripción / reglas |
|---|---|---|---|
| id | bigint | no | PK |
| recaudo_id | FK → recaudos_recaudo | no |  |
| documento_id | FK → facturacion_documentocobro | no |  |
| valor_aplicado | numeric(14, 2) | no | Dinero que entró al banco por este documento. |
| retencion_fuente | numeric(14, 2) | no | defecto 0 |
| retencion_ica | numeric(14, 2) | no | defecto 0 |
| otras_deducciones | numeric(14, 2) | no | defecto 0 |

Restricciones: `aplicacion_recaudo_documento_unica`, `aplicacion_recaudo_no_negativa`


## 7. Tablas previstas para módulos posteriores (no creadas)

| Módulo | Tablas previstas | Se relaciona con |
|---|---|---|
| egresos (etapa 10) | `egresos_categoriaegreso` (con marca de gasto fijo), `egresos_egreso` | empresa, cuenta, proveedor (opcional) |
| inventario (etapa 12) | `inventario_equipo` (marca, modelo, serial, valor, estado), `inventario_asignacion` (equipo ↔ ítem de cotización/proyecto) | cotizacionitem, proyecto |
| DIAN | `dian_documentoelectronico` (CUFE, emisor, receptor, valores) para cruce | documentocobro, egresos |
| Tarifas de referencia | `catalogos_tarifareferencia` (hoja SERVICIOS y VALORESB.DATOS) | categoría, proveedor |
