# Bitácora de avances

Registro cronológico (lo más reciente arriba). Una entrada por sesión de trabajo o tarea terminada:
fecha, tarea (código del roadmap), qué se hizo, verificación ejecutada, pendientes o dudas nuevas.

---

## 2026-12-09 — E0-8: sitio de demostración en internet

**Hecho**
- `render.yaml` (Blueprint de Render: servicio web + PostgreSQL 16 gratis, publica con cada push a `main`).
- `Dockerfile` + `docker/iniciar.sh`: compila React y lo sirve desde Django con WhiteNoise y gunicorn.
- `prod.py`: WhiteNoise, dominio de Render en `ALLOWED_HOSTS`/CSRF, docs de la API solo con sesión.
- Comando `crear_usuarios_demo` (usuarios desde variables de entorno, sin claves en el código).
- `requirements/prod.txt` con gunicorn y whitenoise. Guía en `docs/DEPLOY.md`.

**Verificación**
- `pytest`: 17 pruebas pasan (5 nuevas); `ruff` limpio; build del frontend OK.
- Prueba manual con `config.settings.prod` + gunicorn: `/`, `/ingresar`, rutas de la app, `/assets`, `/static`
  responden 200; `/api/docs/` 403 sin sesión; login del usuario demo entra al menú.
- No se pudo construir la imagen Docker localmente (sin Docker en la sesión); la primera publicación en Render lo valida.

**Pendiente**
- Andrés crea el Blueprint en Render (requiere su cuenta) y define usuarios/claves.

---

## 2026-12-09 — Rediseño visual y de experiencia de la plataforma (T-54, pedido de Andrés)

**Hecho** (solo frontend: sin cambios de lógica, rutas, API ni base)
- Auditoría y plan en `docs/UI_AUDITORIA.md` (fases F1–F5).
- Sistema de diseño en `index.css`: neutros cálidos, índigo para acciones, negro solo para identidad, estados con
  fondo suave, radios, sombras, curvas y animaciones; foco visible en todo; «reducir movimiento» lo apaga todo.
- Iconos Lucide (`lucide-react`, aprobada por Andrés) a través de `Icono.tsx`; se quitaron emojis y flechas de texto.
- Componentes rediseñados (`Boton`, `Aviso`, `Insignia`, `Tarjeta`, campos, `Tabla`, `PanelLateral`, `Dialogo`,
  `Paginador`) y nuevos (`Pestanas`, `notificar`/`ZonaNotificaciones`, `Esqueleto`/`CargandoBloque`/`CargandoFicha`,
  `EstadoVacio`, `BarraFiltros`, `EnlaceVolver`/`EnlaceIr`, `MenuDesplegable`, `useCapaModal`, `useMedia`).
- Menú agrupado, cajón en el celular, migas de pan y menú del usuario. Inicio con agenda y recordatorios en dos
  columnas. Pantallas migradas a pestañas, notificaciones, esqueletos y enlaces comunes.
- Docs: `UX_UI.md` (tokens, iconos, estructura y componentes), DECISIONS T-54, README.

**Verificación**: `scripts\check.ps1` completo en verde (backend sin cambios; frontend 115 pruebas, typecheck, lint
y build). **No** se hizo la revisión visual en un navegador (360/768/1440 px) en esta sesión.

**Pendientes**: revisión en el navegador con Andrés; modo oscuro fuera de alcance; logo y colores oficiales (P-16).

---

## 2026-12-09 — E5-3: cargar el .zip de la factura electrónica de la DIAN ✅ (T-53, pedido de Andrés)

**Hecho** (migración `facturacion 0004`: CUFE único si está lleno; solo agrega una restricción)
- `facturacion/dian.py`: lee en memoria el .zip (PDF + XML) y el XML UBL 2.1 (`AttachedDocument` con la `Invoice`
  adentro, o la `Invoice` sola): número, CUFE, fechas, plazo, emisor, cliente, subtotal, IVA, total, retenciones,
  líneas, notas y validación de la DIAN. Límites contra bombas zip; rechaza DOCTYPE/ENTITY; sin dependencias nuevas.
- `services.revisar_factura_dian` y `proyectos_para_factura`: cruza NIT de empresa y cliente, número/CUFE repetidos,
  IVA y total contra el cálculo, y sugiere el trabajo al que le falta justo ese valor. `registrar_documento` acepta
  `iva_dian`/`total_dian` y no deja registrar si no cuadran (RN-06b) ni repetir un CUFE.
- API `POST /documentos-cobro/leer-dian/` (multipart, permiso de registrar facturas; no guarda nada).
- Frontend: «Cargar el .zip de la DIAN» en «Registrar una factura» (`CargaDian`): llena el formulario, elige el
  trabajo, muestra bloqueos y avisos y no deja registrar mientras haya bloqueos.
- Docs: T-53, MODULES, BUSINESS_PROCESSES, ROADMAP (E5-3), DATABASE (diccionario).

**Verificación**: 23 pruebas nuevas de backend (`test_factura_dian.py`, con XML sintéticos) y 2 de frontend;
`scripts\check.ps1` completo en verde: **478 backend, 115 frontend**. Migración aplicada en la base local.

**Pendientes (decisión de Andrés)**: guardar el PDF y el XML en la plataforma (requiere almacenamiento de archivos);
notas crédito/débito por .zip. Requisito: el NIT de ZËO en Empresas y el NIT de cada cliente deben estar llenos.

---

## 2026-12-09 — E10-2: gastos fijos planeados vs pagados ✅ (etapa 10, D-21, A-09)

**Hecho** (migración `egresos 0003`: tablas `GastoFijo`, `GastoFijoMes` y columna opcional `Egreso.gasto_fijo`)
- Servicios `guardar_gasto_fijo`, `preparar_mes` (idempotente, no toca planes existentes), `planear_mes`; el egreso que
  paga un gasto fijo toma su categoría y debe ser de la misma empresa y categoría.
- `selectors.gastos_fijos_del_mes`: planeado, pagado, falta, estado y atrasado por gasto; sin planear y sin asociar.
- API `/gastos-fijos/` (+ `mes/`, `preparar-mes/`, `{id}/plan/`); admin con los planes por mes.
- Frontend: pestañas en `/egresos` («Egresos» y «Gastos fijos del mes», `?vista=gastos-fijos`); tarjetas planeado /
  pagado / falta, «Preparar el mes», «Registrar pago» por fila (propone lo que falta y asocia el gasto),
  `PanelGastoFijo` (crear, corregir, ajustar lo planeado del mes, desactivar). En el panel de egreso, «¿Paga un gasto
  fijo?» aparece cuando la categoría tiene gastos fijos y propone su valor.
- Docs: T-52, MODULES, DATABASE (diagrama y diccionario), BUSINESS_PROCESSES (P9), ROADMAP.

**Verificación**: 22 pruebas nuevas de backend (`test_gastos_fijos.py`) y 3 de frontend; `scripts\check.ps1` completo
en verde: **455 backend, 113 frontend**. Migración aplicada en la base local de desarrollo.

**Pendientes**: E10-3 (tesorería: préstamos, aportes, traslados), E10-4 (egresos en Cartera), pantalla de cobros sin
documento (E8-0) y adaptar el ETL para cargar EGRESOS MES y GASTOS FIJOS MES en estas tablas.

## 2026-12-09 — E10-1: egresos con categoría ✅ (etapa 10, D-21, A-09)

**Hecho** (`backend/apps/egresos/`, migraciones `egresos 0001` y `0002`, solo tablas nuevas)
- `CategoriaEgreso` (10 categorías de EGRESOS MES; Arriendo y Servicios marcadas como gasto fijo para E10-2;
  «Retiros personales» por confirmar, P-48) y `Egreso` (empresa, fecha, categoría, concepto, valor > 0, cuenta
  opcional, proveedor o nombre de a quién se pagó, referencia, notas, `activo`, `origen_importacion`).
- `services.py` (`guardar_egreso`, `anular_egreso`), `selectors.resumen_egresos`, API `/egresos/` (filtros, `resumen/`,
  `anular/` solo Administrador, sin DELETE) y `/categorias-egreso/`; admin sin borrado. `configurar_roles` incluye
  la app (misma matriz propuesta). Decisiones técnicas en T-51.
- Frontend `features/egresos/`: menú «Egresos», lista por mes con categoría, estado y búsqueda; tarjeta «Salió en el
  mes» y barras por categoría que filtran; panel para registrar o corregir con vista previa en una frase y aviso si
  el proveedor tiene costos de trabajos por pagar (esos se pagan en Cartera).
- Docs: MODULES, DATABASE (diagrama, datos iniciales, diccionario regenerado), BUSINESS_PROCESSES (P9), DECISIONS
  (T-51), ROADMAP. `tools/generar_diccionario.py` incluye `egresos`.

**Verificación**: 25 pruebas de backend (`apps/egresos/tests/`) y 5 de frontend (`EgresosPage.test.tsx`);
`scripts\check.ps1` completo en verde: **433 backend, 110 frontend**. Migración aplicada en la base local de desarrollo.

**Pendientes**: E10-2 (gastos fijos planeados), E10-3 (tesorería), E10-4 (egresos en Cartera); P-48 (retiros del
socio). La migración de EGRESOS MES (fase 8 del ETL) ya tiene destino: falta adaptar el ETL para cargar `Egreso`.

## 2026-12-08 — D-38 y D-39: tarifas de 2025, factura DIAN y retención a proveedores (resuelve P-78, P-79)

**Decisión de Andrés** (recomendación aprobada): la plataforma refleja los documentos legales (factura electrónica,
formulario 350) y no calcula impuestos históricos por su cuenta. Detalle en `docs/DECISIONS.md` D-38 y D-39.

**Hecho**
- `catalogos 0004` (códigos `RF_SERV_D` y `RF_SERV_ND`) y `catalogos 0005` (datos): IVA, RTE FTE y ReteICA con
  vigencia 2025 (mismos valores que 2026) y retención a proveedores por servicios 4 % / 6 % desde 2025, base mínima
  vacía (por confirmar, P-80). Solo agrega filas; probado que se deshace sin tocar las de 2026 y se vuelve a aplicar.
- ETL: R-D8 / V-D6 (`_contra_dian`): decisiones `subtotal_dian`, `iva_dian`, `total_dian`; una diferencia al
  centavo bloquea (`difiere_de_factura_dian`) y el saldo inicial las exige (`sin_valores_dian`). R-G2 usa las
  tarifas a proveedores (ya no la que retienen los clientes): con 6 % el pago queda por revisar
  (`retencion_no_declarante`) y la tarifa va en las notas del pago; si cuadran las dos, no se elige.
- Control **C-16** (formulario 350): tabla `migracion.DeclaracionRetencion` (migración `migracion 0002`), comando
  `etl_declaracion`, admin, decisión `diferencia_explicada` por mes, compuerta de la fase 7 y versión del lote que
  incluye lo declarado.
- Cuestionario del cliente regenerado (48 preguntas): P-54 pide además subtotal, IVA y total de la factura; nuevas
  para la contadora **P-80** (tarifas, bases y vigencias), **P-81** (¿agente retenedor de ReteICA?) y **P-82**
  (hoja «Retenciones declaradas», ene-2025 a nov-2026).
- Docs: DECISIONS (D-38, D-39, P-78/P-79 resueltas, P-80..P-82), BUSINESS_PROCESSES (RN-04, RN-06b), MODULES,
  DATABASE (diccionario), `docs/etl/` (R-D8, R-G2, V-D6, C-16, compuerta 8, guía de ejecución).

**Verificación**: 22 pruebas nuevas (`test_tributario.py`, D-38/D-39 en `test_transformacion.py` y
`catalogos`); `scripts\check.ps1` completo en verde: **408 backend, 105 frontend**.

**Pendientes**: respuestas de la contadora (P-80, P-81, P-82) y de la administradora (P-54 con valores DIAN) antes
de la carga definitiva de las fases 5 y 7. Si la DIAN difiere del cálculo en alguna factura, Andrés decide si la
plataforma acepta el IVA de la factura (cambio de fórmula).

## 2026-12-08 — ETL etapa 3: app `migracion` (E8-1, E8-2) ✅

**Hecho** (`backend/apps/migracion/`, migración `migracion 0001`, solo tablas nuevas)
- **Capa cruda**: `etl_extraer` copia el Excel a `data/originales/<sha256>.xlsx`, lo lee dos veces (valor y fórmula)
  y guarda cada fila con datos en `FilaCruda`. El mismo archivo dos veces no hace nada; `Proveedores.xlsx` se niega
  (D-35). Los originales nunca se modifican (probado con el hash).
- **Perfiles** por hoja (2026 GENERAL ZËO/JB, INGRESOS MES, CONTROL IVA, PROV, EGRESOS MES): encabezados por texto,
  secciones de mes, totales, copias bajo TOTAL AÑO, bloques de PROV. Si falta un encabezado, la hoja se detiene.
- **Reglas puras** (`reglas/`): texto, dinero (R-N), fechas (R-F), documentos (R-D), cuentas y categorías,
  retenciones al peso (R-P3, R-G2), enlace costo ↔ trabajo (R-L1).
- **Transformación** a staging por lote (VALIDO / REVISAR / BLOQUEADO / EXCLUIDO / SIN_DESTINO con motivos):
  homologaciones propuestas (solo las aprobadas cargan), decisiones humanas con precedencia, documentos
  consolidados (D-26), cuentas de cobro repetidas (B-2), anuladas (B-7), saldo inicial (D-34), recaudos y cobros
  sin documento, costos, conciliación de pagos a proveedores, egresos y gastos fijos sin destino.
- **Validación**: controles C-01…C-07, C-09, C-11…C-13 con residual; en cada ensayo, cuadre staging = plataforma y
  V-I1, V-I2, V-I3, V-I5.
- **Carga** por los servicios de negocio (no directo a tablas), en orden de dependencias, con `VinculoCarga` y
  `MarcaRevision` para lo que se carga "por revisar". Ensayo por defecto (se revierte); definitivo con compuertas
  (ensayo aprobado con `etl_aprobar`, misma versión de reglas, permiso de Administrador, `pg_dump` antes).
  Idempotente: lo igual da `ya_existia`, lo cambiado da `conflicto` y no se sobrescribe. **Reversión** que borra
  solo lo que el lote creó y nadie modificó.
- **Reportes** por lote en `data/reportes/lote_<n>/` (resumen y CSV; contienen nombres reales, no se copian a docs).
- Cambios en apps existentes, solo para la migración (T-50): `guardar_costo(permitir_sin_proyecto=True)` y dos
  campos más en `CAMPOS_PROYECTO`. Variables nuevas `ETL_DATA_DIR`, `ETL_PG_DUMP` en `.env.example`. El
  Administrador recibe los permisos de `migracion` en `configurar_roles`.
- Docs: `docs/etl/` actualizados (guía de ejecución con los comandos reales; ajustes frente al diseño en
  `ETL_ARCHITECTURE.md` §10; reglas y controles pendientes en `ETL_TRANSFORMATION_RULES.md` §10 y
  `DATA_VALIDATION.md` §7), diccionario de datos regenerado con las 7 tablas de `migracion`, T-50 en DECISIONS.

**Verificación**: 93 pruebas nuevas con libros Excel **sintéticos** creados en la prueba (nombres inventados; nada de
`data/` ni de los Excel reales): ensayo que no deja nada, compuertas, carga definitiva, idempotencia, conflicto sin
sobrescribir, reversión y reversión que se detiene, falla de un servicio que revierte todo, y el flujo completo por
comandos. `scripts\check.ps1` completo en verde: **386 backend, 105 frontend**.

**Pendientes**
- Piloto (etapa 4) sobre los Excel reales en la base `zeo_migracion_ensayo`.
- Controles C-08, C-10, C-14, C-15; reglas R-N4, R-U3, parte de R-F5, R-P7 y R-U2 (`ETL_TRANSFORMATION_RULES.md` §10);
  `etl_validar`.
- Antes de recargar una versión corregida de un Excel: emparejar filas por contenido.
- Nuevas preguntas para Andrés: **P-78** (tarifas de 2025 para el saldo inicial) y **P-79** (FTE 6 % a proveedores).
- Pantallas de E8-0 y bandeja "Por revisar".

## 2026-12-08 — Cuestionario único para el cliente

- `02_Analisis_y_preguntas/Preguntas_ZEO_para_responder.xlsx` (script
  `02_Analisis_datos_cliente/scripts/generar_cuestionario_unico.py`, lee solo el staging CSV): 45 preguntas abiertas
  (Johan 36, administradora 7, contadora 2) y 13 hojas de casos (316 casos). Hoja «Inicio» con 3 pasos, ejemplos y
  avance por persona calculado con fórmulas; «Preguntas» con opciones sugeridas (se puede escribir otra cosa), estado
  automático y fila verde/naranja; cada hoja de casos con enlace de ida y vuelta y su contador. Listas desplegables
  desde una hoja oculta (corrige el error de las opciones con comas del cuestionario anterior).
- Es el único archivo para enviar: los cuestionarios anteriores y `Respuestas Cliente.xlsx` se movieron, sin
  modificarlos, a `02_Analisis_y_preguntas/Anteriores (no enviar)/`.
- Verificación: lectura con openpyxl (hojas, rangos de las fórmulas, enlaces internos, paréntesis). Sin LibreOffice:
  las fórmulas se calculan al abrir en Excel (`fullCalcOnLoad`).

## 2026-12-08 — ETL etapa 2: ajustes de modelo B-1…B-9 (E8-0) ✅

**Decisión de Andrés**: aprobó el diseño del ETL (D-36, resuelve P-55), con R-P3 y R-G2 como provisionales hasta ver
el piloto, y el matiz de B-2: números de cuenta de cobro repetidos solo para el histórico (D-37).

**Hecho** (migraciones `core 0003`, `terceros 0003`, `costos 0003`, `facturacion 0003`, `recaudos 0003`; todas
agregan, ninguna borra datos; probado que se deshacen y se vuelven a aplicar)
- **B-8** `core.MarcaRevision` + `apps/core/revision.py` (`marcar`, `resolver`, `pendientes`, `anotar_marca`): una
  marca pendiente por registro y motivo; se resuelve con quién, cuándo y qué se decidió; no se borra.
- **B-1** `origen_importacion` en `Cliente`, `Proveedor`, `Recaudo`, `PagoProveedor` y como parámetro de los servicios
  de documentos, recaudos, costos y pagos. (`VinculoCarga` llega con la app `migracion`.)
- **B-2** unicidad del número solo para facturas; cuenta de cobro repetida → error `numero_repetido` que se acepta
  con `confirmar_numero_repetido`; desde `FECHA_CORTE_NUMERACION` (vacía hasta P-71) ya no (D-37).
- **B-3** `Recaudo.medio` (banco/efectivo/canje), cuenta opcional en la base, aplicación a un **proyecto** sin
  documento (CHECK documento o proyecto). Reglas T-48. Cartera: el flujo cuenta el efectivo y no los canjes.
- **B-4** retenciones en `PagoProveedorAplicacion`: bajan el saldo del costo, no suman al valor del pago.
- **B-5** el costo puede ser de la empresa que paga (por defecto la del proyecto; no cambia con pagos).
- **B-7** `DocumentoCobro.reemplazado_por` (solo anulados, mismo cliente y empresa); `anular/` acepta el reemplazo.
- **B-9** costos con marca `pagado_segun_excel_sin_egreso` salen "por confirmar": fuera del saldo, vencidos,
  edades, ranking, alertas y proyección (T-49).
- Arreglo de paso: Cartera ya no falla con costos sin proyecto ni con recaudos sin cuenta.
- Docs: `DATABASE.md` (diccionario regenerado, reglas y cálculos), `DECISIONS.md` (D-36, D-37, T-48, T-49),
  roadmap, `docs/etl/` (estado).

**Verificación**: `scripts\check.ps1` → Todo OK (backend 293 pruebas, 44 nuevas; frontend 105; lint, tipos, build).

**Pendiente**
- Pantallas para lo nuevo (la API ya lo soporta; hoy nada del frontend se rompe): confirmar cuenta de cobro
  repetida, cobro en efectivo/canje sin documento, empresa que paga y retenciones al pagar a un proveedor,
  "por confirmar" en Cartera, reemplazo al anular, bandeja "Por revisar".
- **Siguiente**: etapa 3, app `migracion` (capas cruda y staging, `VinculoCarga`, reglas, carga, reversión,
  reportes) con pruebas sobre Excel sintéticos.

---

## 2026-12-07 — ETL de migración: etapa 1, arquitectura y mapeo (E8) ✅ aprobada (D-36)

**Pedido de Andrés**: diseñar e implementar un ETL profesional (no una carga directa) para llevar toda la información
histórica de los Excel a PostgreSQL, por etapas: arquitectura y mapeo → transformación → pruebas → carga controlada.

**Hecho (solo documentos; sin código ni migraciones)**
- `docs/etl/`: `ETL_ARCHITECTURE.md` (capas cruda / staging / operativa en la misma base, app `migracion`, claves
  naturales, idempotencia, reversión por lote, openpyxl sin pandas), `DATA_MODEL_REVIEW.md` (factibilidad y 9
  brechas B-1…B-9), `DATA_MAPPING.md` (hoja y columna → staging → modelo), `ETL_TRANSFORMATION_RULES.md` (reglas
  R-xx), `DATA_VALIDATION.md` (validaciones, conteos, controles C-01…C-15 y compuertas), `MIGRATION_PLAN.md` (fases
  0–10 por dependencias, piloto en `zeo_migracion_ensayo`), `ETL_EXECUTION_GUIDE.md`.
- `DATA_MIGRATION.md` apunta al diseño nuevo. Preguntas nuevas: **P-54** (fechas de emisión faltantes, para el
  cliente) y **P-55** (aprobación del diseño, para Andrés). Para el cliente, P-54 y P-56…P-71 con sus casos en
  `02_Analisis_y_preguntas/Preguntas_adicionales_migracion_ZEO.xlsx` (generado con
  `02_Analisis_datos_cliente/scripts/generar_preguntas_adicionales.py`; complementa `Preguntas_analisis_datos_ZEO.xlsx`).

**Conclusión de factibilidad**: el núcleo comercial cabe en el modelo; no cabe sin ajustes lo que dependen de B-1…B-9
(numeración de cuentas de cobro, recaudos sin cuenta/efectivo, retenciones a proveedores, empresa que paga, fechas de
emisión faltantes, anuladas, marca de revisión, costos "pagados" sin egreso). Egresos, gastos fijos, inventario y
tarifas no tienen entidad: quedan completos en staging hasta su módulo.

**Siguiente**: con P-55 aprobada, etapa 2 (ajustes de modelo) y etapa 3 (componentes y pruebas con Excel sintéticos).

---

## 2026-12-07 — Día de viaje, factura de varios trabajos, versiones y estados del proyecto (D-31, D-26, D-32, E3-4) ✅

**Pedido de Andrés**: aprobó las recomendaciones (D-31..D-35) y pidió avanzar, pensando en ingresar los datos bien
para validarlos y decidir con ellos.

**Hecho**
- **Día de viaje (D-31, E2-1)**: total del ítem = cantidad × valor + 50 % por cada día de viaje (`FACTOR_DIA_VIAJE`
  en un solo lugar). Los días normales siguen siendo informativos. Migración `cotizaciones 0003` (solo texto de ayuda).
- **Factura que cubre varios trabajos (D-26, A-02, E5-1)**: tabla `DocumentoCobroProyecto` (reparto). La migración
  `facturacion 0002` creó una fila por cada documento que ya existía (reversible). Al registrar se puede marcar
  «Esta factura cubre también otros trabajos de este cliente»: el subtotal es la suma (lo calcula el servidor). Lo
  facturado de cada trabajo y lo que falta por facturar salen del reparto. Los filtros por proyecto (facturas, por
  cobrar, pagos, Cartera) ven también los consolidados, con subconsulta para no duplicar saldos. El flujo mensual
  filtrado por un trabajo cuenta solo su parte (T-44).
- **Versiones (D-32, E2-6)**: «Ajustar (nueva versión)» en una cotización aprobada → borrador `-v2` con los mismos
  ítems; al aprobarla, la anterior queda **Reemplazada** y el mismo proyecto toma cotización, valor y desglose nuevos.
  No se aprueba una versión que valga menos de lo ya facturado. Lista «Versiones» en la ficha; el resumen no cuenta
  las reemplazadas (T-26, T-45). Migración `cotizaciones 0004` (estado de 10 a 12 caracteres y `version_anterior`).
- **Estados del proyecto (D-20, E3-4)**: nuevo estado **En curso** (migración `proyectos 0003`). Botones «Empezó el
  trabajo», «Marcar como realizado», «Cancelar el trabajo» (con confirmación; no si tiene facturas vigentes) y
  «Volver a programado» (T-47).
- Validaciones entre módulos sin romper el sentido de dependencias: proyectos expone `registrar_al_cambiar_valor` y
  `registrar_al_cancelar`; facturación las usa (T-46).
- Quitados los `TODO(P-10)`, `TODO(P-19)`, `TODO(P-24)`, `TODO(P-32)` y `TODO(P-13)`; las funciones citan D-18, D-19,
  D-15, D-31 y D-32.
- Docs: DECISIONS (T-27/T-19/T-31 anotadas, T-44..T-47 nuevas, pendientes limpios), ROADMAP, DATABASE (diccionario
  regenerado, reglas y cálculos), MODULES, BUSINESS_PROCESSES, REQUIREMENTS y CLAUDE.md §12.

**Verificación**: `scripts\check.ps1` → «Todo OK» (249 pruebas de backend, 105 de frontend, ruff, oxlint, typecheck y
build). Migraciones aplicadas en la base local y `configurar_roles` actualizado.

**Pendientes / dudas**
- Andrés puede revisar T-47 (las transiciones de estado, incluido «reabrir»).
- Siguiente, según lo aprobado: E8-0 (A-01, A-06, A-08, A-13, A-16, A-17) y luego la etapa 10 (egresos, gastos fijos y
  tesorería, A-07, A-09). Después, el ensayo de la migración.
- Sigue P-08 y P-09 (cotizaciones), P-07 y P-25 (contadora), P-35..P-50 (Johan), P-51 (Andrés).

---

## 2026-12-07 — Análisis de los Excel del cliente y respuestas del cuestionario (preparación de E8) 📋

**Pedido de Andrés**: análisis profundo de los Excel antes de migrar, sin importar nada. Luego, cruzar las
respuestas del cliente (`02_Analisis_y_preguntas/Respuestas Cliente.xlsx`) y pasarlas a la documentación. ZEO119:
opción (a).

**Hecho**
- Análisis completo en `../02_Analisis_datos_cliente/`: inventario, calidad (Q-01..Q-39), relaciones, mapeo al
  modelo, ajustes propuestos (A-01..A-17), plan de migración, validación financiera, staging por módulo
  (`datos_intermedios/`) y scripts reproducibles. Nada se importó; los originales no se tocaron;
  `Proveedores.xlsx` no se abrió.
- DECISIONS: D-11..D-30 desde las respuestas del cliente (resueltas P-01..P-04, P-06, P-10, P-12, P-15, P-17,
  P-19..P-22, P-24, P-26..P-30); T-11 modificada por D-26 (un documento puede cubrir varios proyectos); P-11 y P-13
  reabiertas por conflicto con T-27 y T-19; P-05, P-08, P-09, P-16, P-25 con respuesta parcial; nuevas P-35..P-53.
- ROADMAP: la etapa 10 (egresos, gastos fijos, tesorería) entra a la primera versión (D-21) y va antes de la
  migración; nueva E8-0 (ajustes de modelo); E3-4 desbloqueada (D-20); E11-3 historial (D-23); E13-3 calendario
  suscribible (D-30). BUSINESS_PROCESSES, REQUIREMENTS, MODULES, DATABASE, DATA_MIGRATION y CLAUDE.md §12 al día.
- Cuestionario nuevo para Johan: `02_Analisis_y_preguntas/Preguntas_analisis_datos_ZEO.xlsx` (P-35..P-50 y la
  lista de trabajos sin documento para clasificar).

**Verificación**: no hubo cambios de código. Cifras del análisis recalculadas desde las filas (`scripts/validacion.py`);
conciliaciones GENERAL vs INGRESOS y BALANCE vs fuentes cuadran al peso.

**Pendientes / dudas**
- El código conserva `TODO(P-10)`, `TODO(P-19)` y `TODO(P-24)`: las reglas ya están confirmadas (D-18, D-19, D-15) y
  coinciden con lo construido; quitar los TODO en la próxima tarea de esos módulos.
- Andrés: P-11, P-13 (conflictos), P-51 (Proveedores.xlsx), P-52 (ajustes de modelo), P-53 (saldos 2025).
- Johan: P-35..P-50. Contadora: P-07, P-25.

---

## 2026-12-07 — Facturación, recaudos y Cartera como centro de control (E5-1, E5-2, E6-1..E6-3, E6-5) ✅ (🔶 P-07, P-10, P-19, P-24, P-34)

**Pedido de Andrés**: «Aprobado, avanza con todo según tus recomendaciones» (fases A, B, C del plan de Cartera).

**Hecho**
- `apps/core`: `vencimientos.py` (umbral «vence pronto» P-19, estados, días y rangos de mora: un solo lugar para
  cobrar y pagar) y `formato.py` (`pesos`, `montos_a_texto`; reemplazan copias en costos).
- `apps/facturacion` (T-41): servicios (registrar, anular, normalizar número; reglas aisladas P-10, P-24, P-07),
  serializadores, filtros, `/documentos-cobro/` con `calcular/`.
- `apps/recaudos` (T-42): migración `0002_activo_referencia` (campos nuevos, no destructiva), selectores de saldo y
  sugerencia, servicios (registrar, anular recaudo, anular documento), `/recaudos/` y `/cuentas-por-cobrar/`.
- `apps/reportes` (nueva, sin tablas; T-40, T-43): `/cartera/resumen|por-cobrar|por-pagar|movimientos/` con filtros
  combinados, edades, ranking, flujo de 6 meses, proyección a 30 días y alertas.
- Frontend: `features/cartera/` (Resumen, Por cobrar, Por pagar, historial de pagos; filtros en la URL; tocar un
  gráfico filtra; panel de movimientos con saldo corrido; registrar pago de cliente con retenciones sugeridas),
  `features/facturacion/` (`/facturacion`, registrar con vista previa, sección en la ficha del proyecto),
  `components/graficos/` (columnas, dona, barras horizontales; SVG propio, con tabla/cifras). «Costos y pagos» sale
  del menú: `/costos` redirige a Cartera. «Su día» también avisa lo que le deben.
- Docs: ROADMAP, DECISIONS (T-40 aprobado, T-41..T-43, notas en P-10 y P-19), MODULES, DATABASE (diccionario
  regenerado), BUSINESS_PROCESSES (P5, P6), CLAUDE.md §12.

**Verificación**: `scripts\check.ps1` → Todo OK (213 pruebas backend, 101 frontend, lint, tipos, build). Endpoints
nuevos consultados en el servidor de desarrollo: 200. No se pudo revisar la pantalla con navegador en esta sesión.

**Pendientes / dudas**
- Respuestas P-07 (retenciones), P-10 (plazo por defecto), P-24 (JB), P-19 (umbral), P-34 (proveedores sin crédito).
- Revisar la pantalla con la usuaria (RNF-01: registrar un pago en menos de un minuto).
- E6-4 (estado de cuenta exportable para el cliente) sigue pendiente (P-25).
- El build avisa que el paquete de JS supera 500 kB: dividir por rutas cuando convenga.

---

## 2026-12-07 — Cartera como centro de control financiero: análisis y prototipo (E6-5) 📐

**Pedido de Andrés**: vista por cobrar, por pagar y consolidada; tarjetas y gráficos; ranking de clientes y
proveedores; días para vencer y de mora; filtros combinados; movimientos por obligación; alertas.

**Hecho**
- Revisión de encaje: los modelos ya lo soportan (`DocumentoCobro`, `Recaudo`/`RecaudoAplicacion`, `CostoProyecto`,
  `PagoProveedor`). «Por pagar» ya existe (etapa 4); «Por cobrar» necesita las etapas 5 (facturas) y 6 (recaudos).
- Prototipo interactivo con datos de ejemplo inventados: `docs/prototipos/cartera/project/Main.dc.html` (filtros,
  tres vistas, flujo mensual en columnas, edades comparadas, dona por estado, ranking, tabla ordenable con días de
  mora, panel de movimientos, «Requiere atención», nota «Cómo leer las cifras»). Colores de series validados para
  daltonismo (azul = le deben, naranja = usted debe; estados con texto, no solo color).
- Docs: REQUIREMENTS (RF-66..RF-69, RF-74, RF-75), ROADMAP (E6-5 con fases), DECISIONS (T-40).

**Pendiente**: visto bueno del prototipo; orden de construcción (ver respuesta a Andrés). Sin cambios de código.

---

## 2026-12-07 — Etapa 4: costos y cuentas por pagar (E4-1, E4-2, E4-3) ✅ (🔶 P-19, P-34)

**Hecho**
- Backend (`apps/costos`): `services.py`, `selectors.py`, `serializers.py`, `filters.py`, `views.py`, `urls.py`.
  Migración `costos.0002_activo` (campo nuevo `activo` en costos y pagos; no destructiva).
  `/costos/` (CRUD sin borrar, `resumen/`, `por-pagar/`, `sugeridos/`, `registrar-varios/`, `anular/`) y
  `/pagos-proveedor/` (registrar, listar, `anular/`). Decisiones T-36..T-39.
- Ficha del proyecto: sección «Costos del trabajo» (total, pagado, falta), «Traer los costos de la cotización» con
  valores editables y aviso de ítems sin costo, agregar/corregir/anular costo en panel lateral.
- `/costos` «Costos y pagos»: «Lo que se debe» (frase «Usted le debe $… a N proveedores; $… vencidos», tarjetas,
  tabla por proveedor, botón Pagar), panel de pago (marcar todo / por mes / algunos, abonos, una empresa por pago,
  frase de confirmación y qué queda debiendo), «Pagos hechos» con detalle y anular, «Consolidado por proveedor»
  por meses (RF-44).
- «Su día»: bloque «Pagos a proveedores» con frase y «Escuchar» cuando hay vencidos o por vencer.
- Docs: DECISIONS (T-36..T-39, P-34 nueva, nota en P-19), ROADMAP, MODULES, DATABASE, BUSINESS_PROCESSES, CLAUDE.md.

**Verificación**: `scripts\check.ps1` completo: **172 pruebas backend** (+30: CA-05, sobrepago con mensaje y sin
guardar nada, abono, empresas mezcladas, anular y volver a pagar, vencimientos, consolidado = suma, sugeridos =
ítems, permisos por rol), **86 frontend** (+7), ruff/typecheck/lint/build OK. Endpoints vivos (403 sin sesión).

**Pendientes / preguntas**: P-34 (vencimiento de proveedores «mensual» o «cuando el cliente pague»: hoy quedan sin
fecha), P-19 (umbral de «vence pronto», hoy 7 días). Anular costos y pagos es solo del Administrador (como anular
cotizaciones); si la usuaria diaria debe poder corregir sus pagos, es cambio de roles (preguntar).

---

## 2026-12-07 — Calendario como base de la programación y recordatorio diario (E3-5, E3-6) ✅

**Pedido de Andrés**: muchos trabajos no llevan cotización; desde el calendario se deben ingresar y editar proyectos;
la plataforma debe dar recordatorios diarios y "hablarle" a la usuaria.

**Hecho**
- Backend: `POST /proyectos/` con `agendar` crea y agenda en una transacción (T-33); `/programacion/agenda/`
  (T-34, "hoy" de Bogotá); filtro `?agendado=false`; validación de rango y de fecha repetida al mover un día.
- Calendario: botón «Agendar un trabajo» y «+» en cada día → panel en 4 pasos (¿para quién? ¿qué? ¿qué días?
  ¿cuánto vale?) o días para un proyecto existente; tocar un trabajo → panel para moverlo, cambiar horas, quitarlo
  y editar sus datos (y el valor si no viene de cotización). Frase de confirmación ("Se agendarán 3 días: …").
- Inicio = «Su día»: saludo por nombre y hora, resumen en frases, hoy / mañana / la semana, proyectos sin día,
  atajos; botón «Escuchar mi día» (voz del navegador, T-35). Campana con el conteo de hoy y aviso diario arriba.
- Proyectos: pestaña «Sin día en el calendario».
- Docs: REQUIREMENTS (RF-36, RF-37), DECISIONS (T-33..T-35, P-33), ROADMAP (E3-5, E3-6), MODULES.

**Verificación**: `scripts\check.ps1` completo: **142 pruebas backend** (+8), **79 frontend** (+9),
ruff/typecheck/lint/build OK. `/api/v1/programacion/agenda/` responde (403 sin sesión).

**Decisión posterior de Andrés (D-10, resuelve P-33)**: por el momento los recordatorios son solo con la plataforma
abierta; no se agrega correo ni WhatsApp. No requiere cambios de código.

---

## 2026-12-07 — Etapa 3: proyectos y calendario (E3-1, E3-2, E3-3) ✅ · E3-4 🔶 P-20

**Hecho**
- **E3-1** Aprobar una cotización crea su proyecto en la misma transacción (T-28): empresa, cliente, referencia,
  trabajo, valor neto = total antes de IVA y desglose por concepto que suma exacto (T-29, `repartir`). Aprobar dos
  veces falla sin duplicar. `aprobar/` acepta la fecha de inicio (de ella salen año y mes, T-30).
- **E3-2** API `/proyectos/` (filtros, búsqueda "rio septiembre", `resumen/`, crear sin cotización con valor = Σ
  desglose, T-31; de cotización no cambia valor ni cliente, P-13). Pantallas: lista con tarjetas, pestañas por estado,
  búsqueda, cliente, mes y año; ficha con datos, desglose, días agendados y espacio para costos/facturas/pagos.
- **E3-3** `Programacion.activo` (migración `proyectos.0002`, solo agrega columna): los días se quitan, no se borran
  (T-32). `POST /proyectos/{id}/agendar/` agenda del día X al Y; `/programacion/?desde=&hasta=` para el calendario.
  Pantalla `/calendario`: mes de lunes a domingo, colores ZËO/JB, toque → ficha del proyecto; lista en celulares.
- Cotización: el diálogo de aprobar pregunta "¿Cuándo empieza el trabajo?" (opcional) y la aprobada muestra
  «Ver el proyecto». `FiltroCliente` pasó a `features/clientes/` (lo usan cotizaciones y proyectos).
  `lib/dinero.sumarDecimales` para la vista previa del desglose (centavos enteros, sin float).
- Docs: DECISIONS (T-28..T-32), MODULES, DATABASE, ROADMAP.

**Verificación**: `scripts\check.ps1` completo: **134 pruebas backend** (+24), **70 frontend** (+12),
ruff/typecheck/lint/build OK. Prueba de humo: `/api/v1/proyectos/` responde (403 sin sesión) por el proxy de Vite.

**Pendiente**: P-20 (estados del proyecto: quién marca "realizado" y "cancelado") bloquea E3-4; P-13 (cambios después
de aprobada); P-08 afecta el reparto del desglose cuando se suman retenciones; P-14 (Google Calendar).

---

## 2026-12-07 — Cotizaciones: los días no multiplican el valor (T-27, resuelve P-11) ✅

**Decisión de Andrés**: "los días no se deben sumar; son base de conocimiento para el cliente de cuántos días se
tardará el proyecto". **Total del ítem = cantidad × valor unitario**; costo = cantidad × costo unitario.

**Hecho**
- `services.py`: se quitó `dias_cobrables`; `total_item` y `costo_item` sin días. Serializador: ya no exige días > 0.
- Migración `cotizaciones.0002_dias_informativos` (solo cambia el texto de ayuda de `dias` y `dias_viaje`; no toca datos).
- Pantalla: Cantidad y Valor por unidad juntos; la operación dice "2 unidades × $ 500.000 = $ 1.000.000"; los días van
  aparte con la nota "Solo informan al cliente cuánto dura el trabajo. No cambian el valor." Documento: columna "Duración".
- Base local: se recalculó la cotización de prueba ZEO-2026-0001 (borrador): subtotal $10.000.000 → $1.000.000.
- Docs: DECISIONS (T-27, T-22, P-11 resuelta), BUSINESS_PROCESSES, REQUIREMENTS RF-21, DATABASE, MODULES, ROADMAP.

**Verificación**: `scripts\check.ps1` completo: **110 pruebas backend**, **58 frontend**, ruff/typecheck/lint/build OK.

**Pendiente**: el texto de condiciones por defecto aún dice "Día de viaje: 50 % de la tarifa". Andrés lo valida
con el cliente → registrado como **P-32**.

---

## 2026-12-06 — Revisión de cotizaciones pedida por Andrés: guía paso a paso, fases, documento e historial ✅

**Reporte de Andrés**: "dos ítems de $500.000 me daban subtotal $10.000.000".
**Causa (verificada en la base local)**: no era el cálculo. Se guardó **un** ítem con cantidad 2 × **10 días** ×
$500.000 = $10.000.000. El campo "Días" traía "1" y al escribir se pegaba al número; la pantalla no mostraba la
multiplicación. Prueba nueva en backend: 2 ítems de $500.000 (1 × 1 día) → $1.000.000.

**Hecho**
- Editor en **4 pasos numerados** con guías cortas (se pueden ocultar, `lib/useAyudas.ts`): 1 ¿Para quién es?
  (empresa en tarjetas ZËO/JB, cliente, contacto, fecha) · 2 ¿Qué trabajo es? (detalles opcionales plegados) ·
  3 ¿Qué se cobra? · 4 Condiciones. Aviso "valores en pesos colombianos (COP)" y lista "Falta por llenar".
- Ítems: al tocar cantidad/días se selecciona todo (lo escrito reemplaza el "1"); la **operación a la vista**
  ("2 unidades × $ 500.000 × 10 días = $ 10.000.000", total del servidor); descripción propuesta con el concepto;
  proveedores agrupados por los que prestan ese concepto; lo interno (proveedor y costo) en un recuadro "solo ZËO".
- Automático al elegir cliente: contacto (si tiene uno solo) y plazo de pago de su ficha. Número de cotización que
  tendrá, visible antes de guardar (`GET /cotizaciones/siguiente-numero/`, no lo reserva).
- **Fases** (`FasesCotizacion.tsx`): Preparar → Enviar → Respuesta. Borrador: «Ver e imprimir» y «Ya la envié al
  cliente». Enviada: «¿Qué respondió el cliente?» con botones grandes **La aprobó / La rechazó**. Rechazada:
  «Hacer nueva propuesta» (duplicar). Anular queda abajo, discreto, solo para quien tiene el permiso.
- **Documento para el cliente** `/cotizaciones/:id/documento`: logo, N.º de cotización, fecha y "válida hasta",
  datos de empresa/cliente/contacto, ítems, totales y condiciones; sin costos ni proveedores. Se imprime o guarda en
  PDF desde el navegador. Logo: archivo `frontend/public/logos/zeo.png` / `jb.png` (mientras no exista, "ZËO" en letras; P-16).
- **Historial**: tarjetas (cantidad, valor cotizado, valor aprobado, tasa de aprobación), pestañas por estado con
  conteo, filtros por texto, cliente y fechas (este mes, mes pasado, últimos 3 meses, este año, año pasado, rango).
  Se aplican solos y quedan en la dirección. API: `?desde=&hasta=` y `GET /cotizaciones/resumen/` (`selectors.py`).
- Ficha del cliente: «Ver sus cotizaciones» y «Nueva cotización» (cliente ya elegido).
- Condiciones por defecto sin "forma de pago" ni "validez" (salen de sus campos; T-24).

**Verificación**
- `scripts\check.ps1` completo: **109 pruebas backend**, **58 frontend**, ruff/typecheck/lint/build OK.

**Pendiente**
- Logo oficial (P-16). La cotización de prueba ya guardada conserva el texto viejo de condiciones (es de prueba).
- Siguen P-08, P-09, P-11, T-21 (quién anula).

---

## 2026-12-06 — Diseño del menú + Etapa 2 (E2-1 a E2-5): cotizaciones 🔶

**Hecho**
- **Diseño** (pedido de Andrés): íconos propios por módulo (`components/Icono.tsx`), animaciones suaves del logo y
  los nombres del menú (respetan "reducir movimiento"), menú que se oculta/muestra y se recuerda
  (`app/useMenuColapsado.ts`); logo en `app/Logo.tsx`. Ver `UX_UI.md` §4.
- **E2-1** `cotizaciones/services.py`: `calcular_totales` (subtotal, retenciones sumadas, IVA solo si la empresa es
  responsable, total), costo y margen esperado por ítem, redondeo a centavos `ROUND_HALF_UP`. Reglas por confirmar
  aisladas: `dias_cobrables` (P-11), `retenciones_sumadas` (P-08).
- **E2-2** `siguiente_numero`: bloquea la fila de la empresa y toma el máximo + 1; formato provisional
  `prefijo_numero` → `ZEO-2026-0001` (P-09).
- **E2-3** API `/cotizaciones/` (lista con filtros empresa/cliente/estado/año/mes/búsqueda; detalle con ítems;
  `enviar`, `aprobar`, `rechazar`, `anular`, `duplicar`; `vista-previa/` que calcula sin guardar). El servidor ignora
  los totales que mande el cliente.
- **E2-4** Pantallas: lista, editor (encabezado, ítems en tarjetas con subir/bajar/duplicar/quitar, cliente con
  búsqueda y creación rápida, contactos del cliente, panel de totales y margen calculado por el servidor mientras se
  escribe) y ficha con botones de estado y confirmación. **E2-5** botón Duplicar.
- `api/tipos.ts`: los errores anidados de DRF (`items.0.proveedor`) se muestran junto al campo del ítem.

**Verificación**
- `scripts\check.ps1` completo: ruff OK, migraciones al día, **100 pruebas backend**, typecheck/lint OK,
  **46 pruebas frontend**, build OK. El caso de ejemplo del Excel (4.445.000 → 5.552.229,05) se reproduce exacto.

**Pendiente**
- Respuestas del cliente: P-08, P-09, P-11 (cambian solo las tres funciones aisladas). P-13 para editar aprobadas.
- Andrés: confirmar T-21 (solo el Administrador anula) y P-31. Probar con Johan armar la cotización de ejemplo.
- Aprobar todavía no crea el proyecto: es E3-1 (etapa 3). No hay prueba de concurrencia real del consecutivo
  (lo protegen el bloqueo de fila y la restricción única).

---

## 2026-12-06 — Cierre de la etapa 1: base local y verificación completa ✅

**Hecho**
- Base local creada en PostgreSQL 18 (usuario `zeo`, base `zeo_dev`) con `scripts\crear_base_local.ps1`,
  ahora idempotente (crea o repara el usuario; no borra la base). `setup.ps1` ahora se detiene si un paso falla
  (antes decía "Listo" aunque la migración fallara). Nuevo `scripts\reparar_acceso_postgres.ps1` para cuando no se
  recuerda la clave de `postgres` (acceso temporal sin clave, siempre restaura `pg_hba.conf`).
- `setup.ps1`: migraciones aplicadas (incluida `terceros.0002`) y roles configurados.

**Verificación**
- `scripts\check.ps1` completo: ruff OK, migraciones al día, `check` OK, **63 pruebas backend pasan**,
  typecheck/lint OK, **33 pruebas frontend pasan**, build OK.

**Pendiente**
- Andrés: `createsuperuser` y revisar las pantallas en el navegador. Instalar Git para hacer el commit.
- Siguiente: etapa 2 en lo que no dependa de P-08/P-09/P-11 (API y pantallas de cotización con el cálculo aislado).

---

## 2026-12-06 — Etapa 1 (E1-1 a E1-5): clientes, proveedores, filtro de empresa y componentes 🧪

**Hecho**
- Entorno local en el equipo de Andrés: `.env` generado con claves aleatorias, `backend/.venv` y `node_modules`
  instalados. Nuevo `scripts/crear_base_local.ps1` (crea usuario y base en PostgreSQL instalado, leyendo `.env`).
- **E1-5** `catalogos`: `services.parametro_vigente()` / `parametros_vigentes()`; API de solo lectura
  `/categorias/`, `/cuentas/`, `/parametros-tributarios/` (+ `vigentes/?fecha=`).
- **E1-2** `core/filters.py` (`FiltroEmpresaMixin`, `filtrar_por_empresa`), `core/mixins.py` (`AuditoriaMixin`,
  `SinBorrarMixin`); `/auth/yo/` devuelve `permisos`. Frontend: `features/empresa/` con selector en la barra superior.
- **E1-3** `terceros`: API `/clientes/` y `/contactos/`; validación de documento y DV del NIT (`services.py`),
  nombres y documentos duplicados con mensaje claro. Migración aditiva `terceros.0002` (`ContactoCliente.activo`).
  Pantallas: lista con búsqueda/filtro/paginación, ficha con edición, contactos y desactivar/activar.
- **E1-4** API `/proveedores/` (sin datos sensibles) y pantallas con categorías, condición de pago y días de crédito.
- **E1-1** 13 componentes en `frontend/src/components/` + `lib/dinero.ts`, `lib/useDebounce.ts`, `api/tipos.ts`.
- Menú: "Proveedores" agregado y "Costos y proveedores" renombrado a "Costos y pagos" (T-16).
- Decisiones técnicas nuevas T-13..T-17 y pregunta P-31 en `DECISIONS.md`. Docs actualizados: MODULES, DATABASE,
  UX_UI §6, README, CLAUDE.md §12.

**Verificación**
- Backend: `ruff check` y `ruff format --check` limpios; `manage.py check` sin problemas; migración generada y
  revisada. Pruebas puras de documento/DV: 12 pasan. **No se corrieron las pruebas con base de datos** (39
  casos nuevos en `catalogos`, `core`, `terceros`, más las 12 de la etapa 0): falta crear el usuario `zeo` en PostgreSQL 18 local (Claude no tiene
  la clave del superusuario `postgres`).
- Frontend: `typecheck`, `lint` sin advertencias, **33 pruebas pasan** (antes 5), `build` OK.
- No se hizo commit: `git` no está instalado en el equipo (la carpeta `.git` existe, rama `master`).

**Pendiente**
1. Andrés: ejecutar `scripts\crear_base_local.ps1`, luego `scripts\setup.ps1` (migraciones + roles) y
   `python manage.py createsuperuser`.
2. Correr `scripts\check.ps1` completo y corregir lo que falle; prueba manual en el navegador. Luego marcar E1 ✅.
3. Instalar Git y hacer el commit `terceros: API y pantallas de clientes y proveedores; filtro de empresa (E1-1..E1-5)`.
4. Respuestas del cliente (P-xx) para desbloquear la etapa 2 (P-08, P-09, P-11) y P-31 (permisos de catálogos).

---

## 2026-12-06 — Etapa 0: base técnica y documentación

**Hecho**
- Estructura del monorepo: `backend/` (Django 5.2 LTS + DRF), `frontend/` (Vite + React 19 + TS + Tailwind 4),
  `docs/`, `scripts/`, `tools/`, configuración de VS Code y de Claude Code.
- Modelos y migraciones de: core (usuario, empresa, auditoría), catálogos, terceros, cotizaciones, proyectos,
  costos, facturación, recaudos. Restricciones de integridad en PostgreSQL.
- Datos iniciales: empresas ZEO/JB, categorías, cuentas BC/RAPPI, parámetros IVA/RTE FTE/RTE ICA.
- Comando `configurar_roles` (Administrador, Operación, Contabilidad — propuesta).
- API: salud, CSRF, login, logout, usuario actual, empresas.
- Frontend: login, menú con módulos (pantallas "pendiente" honestas), cliente API con CSRF, formatos de pesos/fecha.
- Documentación completa en `docs/` (12 documentos + esta bitácora) y `CLAUDE.md`.
- Importador v1 copiado como referencia en `tools/importador_v1/`.

**Verificación**
- Backend: 12 pruebas pasan sobre PostgreSQL 16; `ruff` limpio; `makemigrations --check` sin cambios.
- Frontend: tipos, lint, 5 pruebas y build OK.
- Prueba manual: login a través del proxy de Vite → Django con cookie de sesión y CSRF.

**Pendiente**
- Validación de Andrés del análisis y de las propuestas T-01..T-12 antes de iniciar la etapa 1.
- Respuestas a las preguntas P-xx de `DECISIONS.md`.
