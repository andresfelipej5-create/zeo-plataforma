# Arquitectura del ETL (Excel → PostgreSQL)

> Estado: **aprobado** (D-36) e **implementado** en `backend/apps/migracion/` (etapa 3, 08-dic-2026). Los ajustes
> frente a este diseño están en §10.
> Documentos hermanos: `DATA_MODEL_REVIEW.md` (qué cabe en el modelo), `DATA_MAPPING.md` (columna por columna),
> `ETL_TRANSFORMATION_RULES.md`, `DATA_VALIDATION.md`, `MIGRATION_PLAN.md`, `ETL_EXECUTION_GUIDE.md`.
> Base: el análisis de `../02_Analisis_datos_cliente/` (fuera del repo) y el importador v1 (`tools/importador_v1/`, solo referencia).

## 1. Principios

| # | Principio | Cómo se cumple |
|---|---|---|
| 1 | Los originales no se tocan | Se abren en solo lectura; se copian a `data/originales/<sha256>.xlsx` y se verifica el hash antes de cada corrida |
| 2 | Toda cifra se puede rastrear a su celda | Cada dato guarda `archivo | hoja | fila` (y la columna en la capa cruda) en las tres capas |
| 3 | Nada se decide en silencio | Cada regla deja un motivo; las decisiones que no se pueden tomar con una regla quedan **REVISAR** y las toma una persona (tabla de decisiones, con autor y fecha) |
| 4 | Dos nombres iguales no son el mismo tercero | La homologación de clientes y proveedores es una **propuesta**; solo se carga lo **aprobado** por una persona |
| 5 | No se inventa | Un dato faltante queda vacío y marcado; si el modelo lo exige (p. ej. fecha de emisión), el registro no se carga y queda en staging |
| 6 | Repetible e idempotente | Correr dos veces con los mismos archivos y decisiones da el mismo resultado; lo ya cargado se reconoce por su clave natural |
| 7 | Reversible | Cada carga es un **lote**; todo lo que creó queda enlazado y se puede revertir mientras nadie lo haya modificado en la plataforma |
| 8 | Primero ensayo, luego carga | El modo por defecto es **ensayo** (transacción que se revierte + reporte). La carga definitiva exige un ensayo aprobado con las mismas reglas y los cuadres en cero |
| 9 | El Excel no manda en los totales | Ningún `TOTAL MES`/`TOTAL AÑO` se carga; se recalculan desde las filas y se usan solo para explicar diferencias |

## 2. Vista general

```
01_Fuentes_cliente/*.xlsx  (solo lectura)
        │  copia + sha256
        ▼
┌──────────────── CAPA CRUDA (raw) ────────────────┐
│ data/originales/<sha256>.xlsx   (copia exacta)   │
│ migracion_archivofuente   (1 por archivo/hash)   │
│ migracion_filacruda       (1 por fila de hoja:   │
│   celdas JSONB: valor, fórmula, tipo, formato)   │
└──────────────────────┬───────────────────────────┘
                       │ perfiles de hoja + reglas (Python puro)
                       ▼
┌──────────────── CAPA STAGING ────────────────────┐
│ migracion_lote            (una corrida)          │
│ migracion_registrostaging (entidad, clave natural│
│   datos normalizados JSONB, estado, motivos,     │
│   filas de origen)                               │
│ migracion_homologacion    (alias → tercero)      │
│ migracion_decision        (decisiones humanas)   │
└──────────────────────┬───────────────────────────┘
                       │ servicios de cada app (no SQL directo)
                       ▼
┌──────────────── CAPA OPERATIVA ──────────────────┐
│ tablas de negocio (terceros, proyectos,          │
│   facturacion, recaudos, costos, …)              │
│ migracion_vinculocarga  (lote ↔ registro ↔ objeto│
│ migracion_marcarevision (registro "por revisar") │
└──────────────────────────────────────────────────┘
```

Todo vive en **la misma base PostgreSQL** y en **una app Django nueva, `apps/migracion`**, que depende de todas las
demás y de la que no depende ninguna (respeta la dirección de dependencias de CLAUDE.md §2). No hay esquemas ni bases
adicionales: con ~1.500 filas no se justifican.

## 3. Las tres capas

### 3.1 Cruda (raw): copia sin modificar

- **Archivo**: se copia byte a byte a `data/originales/` (ignorado por Git) con nombre = sha256. Si el hash ya existe,
  no se vuelve a extraer: la capa cruda es **inmutable y de solo agregar**.
- **`ArchivoFuente`**: nombre original, sha256, tamaño, fecha de modificación, fecha de extracción, hojas encontradas.
  Única por sha256. Un archivo "actualizado" (mismo nombre, otro hash) es un `ArchivoFuente` nuevo; el anterior se
  conserva y se puede comparar (ver §6).
- **`FilaCruda`**: `(archivo, hoja, fila)` único; `celdas` JSONB `{ "D": {"v": "2271047.69", "f": "=SUM(D3:D9)",
  "t": "n", "fmt": "#,##0"} }`; `hash_contenido`; `vacia` (bool). Se leen **todas** las filas con datos de **todas**
  las hojas (también las derivadas: sirven para validar). Los números se guardan como **texto** (`repr` del valor de
  Excel) para no perder ni redondear nada; las fechas en ISO; los errores (`#REF!`) como tales.
- Se abre el libro **dos veces** con openpyxl: `data_only=True` (valor que Excel guardó) y `data_only=False` (fórmula).
  Así se detecta una fórmula reemplazada por un número (Q-20) y un subtotal dentro de una fila de datos (Q-21).
- El color de relleno se guarda (`"c"`) solo como evidencia: **nunca** se usa como estado (D-11/§2.6 de calidad).

### 3.2 Staging: datos limpios y estandarizados, todavía fuera del negocio

- **`Lote`**: una corrida del ETL. Guarda archivos usados (hashes), versión de reglas (hash del código de
  `migracion/reglas` + decisiones + homologaciones vigentes), modo (ENSAYO / DEFINITIVO), estado (EXTRAIDO,
  TRANSFORMADO, VALIDADO, CARGADO, FALLIDO, REVERTIDO), usuario, fechas, conteos y totales (JSONB) y ruta del reporte.
- **`RegistroStaging`**: uno por registro de negocio **propuesto** (un trabajo, un documento, un recaudo, un costo…).
  - `entidad` (CLIENTE, PROVEEDOR, PROYECTO, DOCUMENTO, RECAUDO, COSTO, PAGO_PROVEEDOR, EGRESO, GASTO_FIJO, INVENTARIO,
    TARIFA…), `clave_natural` (ver §4), `datos` JSONB (valores normalizados, con tipos de negocio: dinero como texto
    decimal, fechas ISO), `originales` JSONB (los textos del Excel que se transformaron), `filas_origen` (M2M a
    `FilaCruda`: un documento une filas de varias hojas), `estado`, `motivos` (lista de códigos), `dependencias`
    (claves naturales de los registros de los que depende).
  - Estados: **VALIDO** (listo para cargar) · **REVISAR** (se puede cargar pero queda marcado, D-16) · **BLOQUEADO**
    (no se puede cargar: falta un dato obligatorio, una dependencia, o una decisión) · **EXCLUIDO** (copia, total,
    fila de control; con motivo) · **SIN_DESTINO** (dato válido sin entidad en la plataforma todavía: egresos,
    inventario, tarifas… se conserva aquí hasta que exista el módulo).
- El staging se **regenera completo en cada lote** (es barato) desde la capa cruda + reglas + decisiones. Lo que
  persiste entre lotes son las **decisiones** y **homologaciones**, que se guardan por clave natural, no por id de
  staging.
- **`Homologacion`**: `tipo` (CLIENTE, PROVEEDOR, CUENTA, CATEGORIA), `texto_normalizado` (único por tipo),
  `destino_nombre` (nombre canónico), `destino_id` (si ya existe en la plataforma), `estado` (PROPUESTA, APROBADA,
  RECHAZADA), `regla` (cómo se propuso), `aprobado_por`, `aprobado_en`. Las reglas automáticas solo **proponen**.
- **`Decision`**: `clave_natural` + `campo` + `valor` + `justificacion` (texto y, si aplica, la pregunta P-xx o
  decisión D-xx) + usuario + fecha + `vigente`. Ejemplos: "este trabajo de JB es el mismo que el de ZËO (D-13)",
  "excluir esta fila", "la fecha legible de `09/042026` es 09-abr-2026". Nunca se borran: una decisión nueva reemplaza
  a la anterior y la anterior queda con `vigente = False`.

Los nombres reales de clientes y proveedores (alias, variantes) **viven solo en la base** (Homologacion/Decision) y en
`data/`. El código y las pruebas no los contienen (CLAUDE.md §5); las pruebas usan nombres inventados.

### 3.3 Operativa: la plataforma

- La carga usa **los servicios de cada app** (`services.py`), no `bulk_create` ni SQL: así se aplican las mismas
  reglas de negocio que en la pantalla (totales, IVA según empresa, vencimiento, unicidades). Donde un servicio exige
  algo que el histórico no trae, se documenta en `DATA_MODEL_REVIEW.md` y se agrega un parámetro explícito
  (p. ej. `origen_importacion`), nunca un atajo.
- **`VinculoCarga`**: `lote`, `registro` (staging), `clave_natural`, `content_type` + `object_id` del objeto creado,
  `accion` (CREADO / YA_EXISTIA / ACTUALIZADO), `hash_datos` (para detectar cambios en una recarga). Único por
  `(content_type, clave_natural)`: es la llave de la idempotencia.
- **`MarcaRevision`** (ajuste A-17, ver review): `content_type` + `object_id`, `motivos`, `detalle`, `resuelta_por`,
  `resuelta_en`. Una sola tabla genérica en lugar de dos columnas en cada modelo de negocio.
- Usuario técnico `migracion` (sin contraseña utilizable, inactivo para login) como `creado_por` de lo importado.

## 4. Claves naturales (idempotencia y trazabilidad)

| Entidad | Clave natural | Por qué |
|---|---|---|
| Registro de una fila | `<archivo>|<hoja>|<fila>` con `<archivo>` = código corto (`CG_ZEO`, `CG_JB`) | Es lo que ya usa `origen_importacion` |
| Registro que une filas | clave del concepto: `DOC|<empresa>|<tipo>|<numero>[|<fila>]` | Un documento aparece en 2–4 hojas (Q-04) |
| Cliente / proveedor | `TERCERO|<tipo>|<id homologación>` | El nombre puede cambiar al aprobarse; la homologación no |
| Proyecto saldo inicial | `SALDO2025|<id homologación cliente>` | D-34 |

Las filas de un mismo archivo **cambian de número** si el cliente inserta una fila. Por eso, al comparar un archivo
actualizado con uno anterior, se emparejan por **contenido** (hash de las celdas de negocio) y no solo por número de
fila (§6). La carga nunca confía en el número de fila de un archivo nuevo sin ese emparejamiento.

## 5. Componentes (app `apps/migracion`)

| Módulo | Responsabilidad | Depende de |
|---|---|---|
| `extraccion/` | `FuenteExcel` (openpyxl): copia, hash, lectura doble (valor/fórmula), `FilaCruda`. Interfaz `Fuente` para otras fuentes (CSV, API) | openpyxl |
| `perfiles/` | Un **perfil por tipo de hoja** (2026 GENERAL ZËO, 2026 GENERAL JB, PROV, INGRESOS MES, EGRESOS MES, GASTOS FIJOS MES…): ubica el encabezado por texto (no por letra fija), define columnas, secciones de mes, filas de total y fin de datos | — |
| `reglas/` | Funciones puras de normalización (texto, dinero, fechas, documentos, bancos, categorías). Sin Django, 100 % probadas | — |
| `transformacion/` | Construye `RegistroStaging` por entidad aplicando perfiles + reglas + decisiones | reglas, perfiles |
| `relaciones/` | Resuelve enlaces: trabajo ↔ documento ↔ recaudo, costo ↔ trabajo, pago ↔ costos, homologación de terceros. Marca AMBIGUO / SIN_ENLACE | transformacion |
| `validacion/` | Reglas de validación por registro y por lote; cuadres (`DATA_VALIDATION.md`) | — |
| `carga/` | Un cargador por entidad, en orden de dependencias, usando los servicios de las apps; `VinculoCarga`; reversión | apps de negocio |
| `reportes/` | Reporte Markdown + CSV por lote (conteos, cuadres, pendientes) en `data/reportes/` y resumen en `Lote` | — |
| `management/commands/` | `etl_extraer`, `etl_transformar`, `etl_cargar`, `etl_revertir`, `etl_reporte`, `etl_estado` | todo |

Interfaz común de un paso: `ejecutar(lote, opciones) -> ResultadoPaso(conteos, errores)`. Cada paso registra en el log
(`logging`, logger `zeo.migracion`) y en `Lote.conteos`; un error inesperado deja el lote en FALLIDO con la traza en
el reporte, sin cambios en la capa operativa.

## 6. Actualizaciones de archivos y fuentes nuevas

- **Archivo nuevo del mismo tipo** (p. ej. el Excel de enero 2027): se registra con su hash; usa el mismo perfil. Si el
  encabezado no coincide con el perfil, la extracción de esa hoja **se detiene** con un error claro (no se lee
  "a ciegas" por letra de columna).
- **Versión actualizada de un archivo ya cargado**: se compara con la anterior (filas nuevas, cambiadas, desaparecidas,
  emparejadas por contenido). Lo nuevo se carga; lo cambiado **no sobrescribe**: queda como conflicto para revisión,
  y si el objeto fue editado en la plataforma después de cargarlo (`actualizado_por` ≠ usuario `migracion`), nunca se
  toca. Lo desaparecido se reporta (no se borra).
- **Fuente nueva** (CSV del banco, otra hoja): se implementa una clase `Fuente` y un perfil; el resto del flujo no
  cambia.
- **Automatización**: los comandos son no interactivos y devuelven código de salida ≠ 0 si un cuadre falla; se pueden
  programar (tarea programada de Windows o cron) para validaciones periódicas en modo ensayo.

## 7. Tecnología

| Opción | Decisión | Por qué |
|---|---|---|
| Python + Django (management commands, ORM, transacciones) | **Sí** | Ya es el stack; reutiliza servicios y validaciones del negocio |
| openpyxl | **Sí** (ya está en `requirements/base.txt`) | Lee valor y fórmula por celda, colores y formatos; suficiente para ~1.500 filas |
| PostgreSQL (JSONB, transacciones, restricciones) | **Sí** | Ya es la base; JSONB evita crear una tabla por cada forma de hoja |
| pandas | **No** | Convierte montos a `float64` (contra la regla de `Decimal`), pierde la fórmula y el formato de la celda, y agrega una dependencia grande sin beneficio con este volumen. Si un día hay fuentes de cientos de miles de filas se reevalúa |
| Airflow, Celery, dbt, herramientas ETL | **No** | Sobredimensionado para una corrida manual por mes; los comandos se pueden programar |

## 8. Seguridad

- `Proveedores.xlsx` **no se registra ni se lee** (D-35): el extractor tiene una lista de archivos prohibidos y falla si
  se le pasa. Los datos sensibles de proveedores se cargarán en un paso aparte cuando existan las autorizaciones (D-22).
- `data/` (originales, reportes, CSV) está fuera de Git. Los reportes en `data/reportes/` contienen nombres reales:
  no se copian a `docs/`.
- Los comandos de carga definitiva y reversión exigen `--confirmar` y un usuario con permiso
  `migracion.cargar_definitivo` (solo Administrador).
- La capa cruda guarda solo lo que hay en los archivos permitidos; no se registran contraseñas ni credenciales.

## 9. Qué no hace este ETL

- No corrige los originales ni "arregla" datos sin dejar rastro.
- No une terceros por coincidencia de nombre.
- No crea pagos, retenciones ni fechas que el Excel no tenga (ver `ETL_TRANSFORMATION_RULES.md` §6).
- No migra hojas derivadas como registros (CARTERA, CONTROL IVA, BALANCE, INGRESOS de 2025…): se usan para validar.

## 10. Implementación: ajustes frente al diseño (etapa 3)

Ninguno cambia la arquitectura de la plataforma; se documentan para que el diseño y el código digan lo mismo.

| Tema | Diseño | Implementado | Por qué |
|---|---|---|---|
| Clave de clientes y proveedores (§4) | `TERCERO|<tipo>|<id homologación>` | `TERCERO|<tipo>|<nombre destino normalizado>`; saldo inicial `SALDO2025|TERCERO|CLIENTE|<nombre>` | Varias escrituras (varias homologaciones) llevan al mismo tercero: con el id saldrían varios clientes iguales. El nombre destino solo existe si una persona aprobó la homologación (R-T1), así que no se une por coincidencia |
| Módulos (§5) | Paquetes `extraccion/`, `perfiles/`, `transformacion/`, `relaciones/`… | Módulos `extraccion.py`, `perfiles.py`, `transformacion.py` (incluye relaciones), `validacion.py`, `carga.py`, `reportes.py`, `version.py`, `decisiones.py` y el paquete `reglas/` (funciones puras) | Con ~1.500 filas y 6 hojas no hace falta un paquete por paso; la separación de responsabilidades se mantiene. La interfaz genérica `Fuente` (CSV, API) no se construyó: hoy solo hay Excel |
| Comandos (§5) | 6 comandos | 10: se suman `etl_aprobar` (compuerta 1), `etl_decidir`, `etl_homologar` y `etl_declaracion` (formulario 350, D-39; con su tabla `DeclaracionRetencion`). `etl_validar` no existe: la verificación contra la plataforma corre dentro de cada ensayo | Las aprobaciones quedan con autor y fecha sin depender del admin |
| Filas vacías (§3.1) | Se guardan | No se guardan en `FilaCruda` | No traen datos; el número de fila de cada dato sí se conserva |
| Usuario técnico | `migracion` | Se crea solo al cargar, inactivo y con contraseña inutilizable: nadie puede iniciar sesión con él | Distingue lo importado de lo editado a mano (reversión) |
| Servicios de negocio | Sin cambios | Tres parámetros solo para la migración, no expuestos en la API: `registrar_recaudo(exigir_cuenta=False)` (B-3), `guardar_costo(permitir_sin_proyecto=True)` (costos sin trabajo claro, exige la empresa) y `CAMPOS_PROYECTO` acepta `dias_texto_origen` y `origen_importacion` | Cargar por los servicios (con sus validaciones) y no escribir directo en las tablas |
| **Versión actualizada de un archivo** (§6) | Emparejar filas por contenido | **Pendiente.** Hoy la idempotencia es por clave natural (`archivo|hoja|fila`): lo igual da `ya_existia` y lo distinto da `conflicto` (no se sobrescribe) | Suficiente para la carga inicial. **Antes de recargar una versión corregida** de un Excel ya cargado hay que construir el emparejamiento: si el cliente inserta una fila, las de abajo cambian de número y la última podría entrar como nueva |
| Hojas SERVICIOS, VALORESB.DATOS, INVENTARIO | Fases 9–10 | Solo capa cruda (sin staging) | Esperan sus módulos |
| Bloques consolidados de PROV (filas 222–447) | Detección por estructura | Heurística (fila sin trabajo después del total del año): queda EXCLUIDO con `bloque_conciliacion_prov` | Verificar en el piloto con los datos reales |
