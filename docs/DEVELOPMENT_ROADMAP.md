# Plan de desarrollo

Desarrollo en **etapas pequeñas y verificables**. Cada etapa termina con algo que Johan puede ver en la revisión
semanal. No se empieza una etapa sin cerrar la anterior (salvo que se indique que pueden ir en paralelo).
Toda tarea cumple además la **Definición de Terminado** de `TESTING.md` §4.

Prioridad: **P1** = necesaria para el flujo completo de la primera versión · **P2** = primera versión, puede
esperar a final de etapa · **P3** = posterior.

Estado: ✅ hecho · 🔶 bloqueado por decisión · ⬜ pendiente.

## Resumen de etapas

| Etapa | Objetivo | Resultado visible | Bloqueos |
|---|---|---|---|
| 0 | Base técnica | Login, menú, modelos y migraciones, pruebas | — ✅ |
| 1 | Clientes, proveedores y componentes base | Crear/buscar clientes y proveedores; filtro ZËO/JB | — |
| 2 | Cotizaciones | Cotizar con ítems y totales; aprobar | P-08, P-09, P-11 |
| 3 | Proyectos y calendario | Proyecto creado desde la cotización; calendario | P-13, P-20 |
| 4 | Costos y cuentas por pagar | Costos por proyecto; pagos a proveedores | — |
| 5 | Facturación | Registrar facturas y cuentas de cobro | P-10, P-24 |
| 6 | Recaudo y cartera | Registrar pagos; cartera con vencimientos y alertas | P-07, P-19 |
| 7 | Rentabilidad, IVA y tablero | Flujo completo + tablero de 10 s | P-17 |
| 8 | Migración de los Excel 2026 | Datos reales en la plataforma | P-01..P-04, P-26, P-29 |
| 9 | PDF y envío de cotización | PDF con logo | P-15, P-16 |
| 10 | Egresos y gastos fijos | Registro de egresos | P-21 |
| 11 | Despliegue en la nube | Plataforma en el dominio | P-05, P-06, P-28 |
| 12 | Inventario | Equipos y checklist | D-03 |

**Primera versión funcional = etapas 1 a 7.** La etapa 8 puede adelantarse en paralelo a la 4–7 en cuanto se
respondan P-01..P-04, porque Johan entenderá mejor la plataforma con sus propios datos.

---

## Etapa 0 — Base técnica ✅

| Tarea | Estado |
|---|---|
| E0-1 Estructura del monorepo, settings por entorno, `.env.example` | ✅ |
| E0-2 Modelos de core, catálogos, terceros, cotizaciones, proyectos, costos, facturación, recaudos + migraciones | ✅ |
| E0-3 Datos iniciales (empresas, categorías, cuentas, parámetros) y comando `configurar_roles` | ✅ |
| E0-4 API de salud y autenticación por sesión con CSRF; empresas | ✅ |
| E0-5 Frontend: Vite + React + TS + Tailwind, cliente API, login, menú con módulos pendientes | ✅ |
| E0-6 Pruebas iniciales backend (12) y frontend (5); `scripts/check.sh` | ✅ |
| E0-7 Documentación `docs/` y `CLAUDE.md` | ✅ |
| E0-8 Sitio de demostración en Render (Docker, WhiteNoise, usuarios de demo) — `docs/DEPLOY.md` | ✅ |

---

## Etapa 1 — Clientes, proveedores y componentes base

### E1-1 Componentes de interfaz base
- **Módulo**: frontend/components · **Prioridad**: P1 · **Depende de**: E0-5
- **Descripción**: componentes de `UX_UI.md` §6 (`Boton`, `CampoTexto`, `CampoDinero`, `CampoFecha`, `SelectorBuscable`, `Tabla`, `Insignia`, `Tarjeta`, `Dialogo`).
- **Archivos**: `frontend/src/components/*.tsx` (+ `*.test.tsx`).
- **Terminado cuando**: se usan en el login y en E1-3; `CampoDinero` muestra `1.234.567` y entrega `"1234567.00"`.
- **Pruebas**: Vitest de `CampoDinero` (formato y valor), `Tabla` (totales), `SelectorBuscable` (busca y selecciona).

### E1-2 Filtro global de empresa
- **Módulo**: core · **Prioridad**: P1 · **Depende de**: E0-4
- **Descripción**: selector ZËO / JB / Ambas en la barra superior, guardado en `localStorage`; hook `useEmpresa()`; en backend, mixin `FiltroEmpresaMixin` que aplica `?empresa=`.
- **Archivos**: `backend/apps/core/filters.py`, `frontend/src/features/empresa/*`, `AppLayout.tsx`.
- **Terminado cuando**: cualquier lista que use el mixin filtra por empresa; el selector persiste al recargar.
- **Pruebas**: pytest del mixin con datos de las dos empresas; Vitest del hook.

### E1-3 API y pantallas de clientes y contactos
- **Módulo**: terceros · **Prioridad**: P1 · **Depende de**: E1-1
- **Descripción**: CRUD (sin borrar: desactivar), búsqueda por nombre/documento, contactos anidados. Validar documento y DV opcionales.
- **Archivos**: `backend/apps/terceros/{serializers,views,urls}.py`, `config/urls.py`, `frontend/src/features/clientes/*`, `app/modulos.ts`.
- **Terminado cuando**: Operación crea, edita, busca y desactiva; Contabilidad solo ve; nombre duplicado muestra error claro.
- **Pruebas**: permisos por rol; duplicado (mayúsculas); búsqueda; Vitest del formulario.

### E1-4 API y pantallas de proveedores
- **Módulo**: terceros · **Prioridad**: P1 · **Depende de**: E1-3
- **Descripción**: CRUD de proveedores con condición de pago, días de crédito y categorías. **Sin** datos sensibles (se dejan para P-22).
- **Archivos**: igual que E1-3, `features/proveedores/*`.
- **Terminado cuando**: igual que E1-3; los días de crédito se editan a mano.
- **Pruebas**: permisos; validación días de crédito ≥ 0; el serializador no expone `datos_sensibles`.

### E1-5 Catálogos de solo lectura en la API
- **Módulo**: catalogos · **Prioridad**: P1 · **Depende de**: E0-3
- **Descripción**: endpoints de lectura de categorías, cuentas y parámetros vigentes; servicio `parametro_vigente(codigo, fecha)`.
- **Archivos**: `backend/apps/catalogos/{services,serializers,views,urls}.py`.
- **Terminado cuando**: el frontend puede poblar selectores; el servicio devuelve el parámetro según la fecha.
- **Pruebas**: `parametro_vigente` con dos vigencias; error si no hay parámetro.

---

## Etapa 2 — Cotizaciones

### E2-1 Servicio de cálculo de cotización
- **Módulo**: cotizaciones · **Prioridad**: P1 · **Depende de**: E1-5 · **Bloqueo**: 🔶 P-08 (fórmula de retenciones), P-11 (día de viaje)
- **Descripción**: `calcular_totales(cotizacion)`: total ítem, subtotal, retenciones si `sumar_retenciones`, IVA solo si la empresa es responsable, total; redondeo documentado.
- **Archivos**: `backend/apps/cotizaciones/services.py`, `tests/test_calculos.py`.
- **Terminado cuando**: reproduce exactamente la cotización de ejemplo (ver `TESTING.md` §2) y JB sale sin IVA.
- **Pruebas**: caso de ejemplo; JB; sin retenciones; día de viaje; ítems con cantidades decimales.

### E2-2 Consecutivo de cotización
- **Módulo**: cotizaciones · **Prioridad**: P1 · **Depende de**: E2-1 · **Bloqueo**: 🔶 P-09
- **Descripción**: `siguiente_numero(empresa, fecha)` seguro ante concurrencia (`select_for_update`).
- **Terminado cuando**: dos cotizaciones simultáneas no repiten número.
- **Pruebas**: secuencia; por empresa; formato acordado.

### E2-3 API de cotizaciones con ítems
- **Módulo**: cotizaciones · **Prioridad**: P1 · **Depende de**: E2-1, E2-2
- **Descripción**: crear/editar en borrador con ítems anidados (el servidor recalcula totales); listar con filtros (empresa, cliente, estado, mes, búsqueda); acciones `enviar`, `aprobar`, `rechazar`, `anular`. Solo se editan en borrador (salvo lo que decida P-13).
- **Archivos**: `serializers.py`, `views.py`, `urls.py`, `tests/test_api.py`.
- **Terminado cuando**: los totales enviados por el cliente se ignoran; transiciones inválidas devuelven 400.
- **Pruebas**: permisos; transiciones de estado; recálculo; ítem con fuente proveedor sin proveedor → 400.

### E2-4 Pantallas de cotización
- **Módulo**: frontend/cotizaciones · **Prioridad**: P1 · **Depende de**: E2-3, E1-1
- **Descripción**: lista; editor con encabezado e ítems (agregar, reordenar, duplicar fila), vista previa de totales, columnas de costo/proveedor y margen esperado; botones de estado.
- **Terminado cuando**: un usuario arma la cotización de ejemplo en < 5 minutos y el total coincide.
- **Pruebas**: Vitest del editor (agregar ítem, mostrar error del servidor).

### E2-5 Duplicar cotización
- **Prioridad**: P3 · **Depende de**: E2-3 · Acción `duplicar` que crea un borrador nuevo con los mismos ítems.

---

## Etapa 3 — Proyectos y calendario

### E3-1 Aprobar cotización crea proyecto
- **Módulo**: cotizaciones/proyectos · **Prioridad**: P1 · **Depende de**: E2-3 · **Bloqueo**: 🔶 P-13 (cambios posteriores)
- **Descripción**: `aprobar(cotizacion)` en una transacción: estado + fecha, crea `Proyecto` (empresa, cliente, referencia, valor neto) y `ProyectoDesglose` agrupando ítems por categoría.
- **Archivos**: `backend/apps/cotizaciones/services.py`, `backend/apps/proyectos/services.py`.
- **Terminado cuando**: el desglose suma el valor neto; aprobar dos veces falla.
- **Pruebas**: integración aprobación → proyecto; idempotencia; desglose.

### E3-2 API y pantallas de proyectos
- **Prioridad**: P1 · **Depende de**: E3-1
- **Descripción**: lista con filtros (empresa, cliente, mes, estado, búsqueda), crear sin cotización, **ficha del proyecto** con pestañas (datos, desglose, programación; costos/facturas/pagos se llenan en etapas siguientes).
- **Terminado cuando**: buscar "rio septiembre" encuentra los proyectos de RIO de septiembre.
- **Pruebas**: filtros y búsqueda combinada; permisos.

### E3-3 Programación y calendario
- **Prioridad**: P1 · **Depende de**: E3-2 · **Bloqueo parcial**: 🔶 P-14 (Google Calendar: no se integra en esta etapa)
- **Descripción**: agregar días a un proyecto; endpoint por rango de fechas; vista de calendario mensual.
- **Terminado cuando**: los días agendados aparecen en el mes correcto y enlazan a la ficha.
- **Pruebas**: endpoint por rango; Vitest del calendario (render de eventos).

### E3-4 Estados del proyecto
- **Prioridad**: P2 · **Bloqueo**: 🔶 P-20 · Acciones `marcar_realizado`, `cancelar` con reglas acordadas.

---

## Etapa 4 — Costos y cuentas por pagar

### E4-1 Costos del proyecto
- **Módulo**: costos · **Prioridad**: P1 · **Depende de**: E3-2, E1-4
- **Descripción**: CRUD de costos en la ficha del proyecto; acción "sugerir desde la cotización" (ítems con proveedor y costo estimado). Empresa del costo = empresa del proyecto.
- **Archivos**: `backend/apps/costos/{services,serializers,views,urls}.py`, `features/costos/*`.
- **Terminado cuando**: los costos sugeridos coinciden con los ítems; la ficha muestra total de costos.
- **Pruebas**: sugerencia; validación de empresa; permisos.

### E4-2 Pagos a proveedores con aplicación
- **Prioridad**: P1 · **Depende de**: E4-1
- **Descripción**: `registrar_pago_proveedor(proveedor, fecha, cuenta, aplicaciones)` transaccional; valida que Σ aplicaciones = valor del pago y que ninguna supere el saldo del costo (`select_for_update`).
- **Terminado cuando**: un pago que cubre dos costos los deja en 0; un sobrepago falla con mensaje claro.
- **Pruebas**: CA-05; sobrepago; pago parcial; concurrencia básica.

### E4-3 Cuentas por pagar
- **Prioridad**: P1 · **Depende de**: E4-2
- **Descripción**: selector `cuentas_por_pagar(empresa, proveedor, corte)` con saldo, vencimiento y días vencidos; pantalla por proveedor con consolidado del periodo y botón "pagar seleccionados".
- **Terminado cuando**: el consolidado de un proveedor en un mes coincide con la suma manual.
- **Pruebas**: vencimiento con y sin días de crédito; filtro empresa.

---

## Etapa 5 — Facturación

### E5-1 Registrar documento de cobro
- **Módulo**: facturacion · **Prioridad**: P1 · **Depende de**: E3-2 · **Bloqueo**: 🔶 P-10 (plazo por defecto), P-24 (JB)
- **Descripción**: `registrar_documento(proyecto, tipo, numero, fecha_emision, subtotal)`; IVA según empresa; vencimiento = emisión + plazo del cliente (o por defecto); retenciones esperadas; normaliza número (ZEO124, CC005).
- **Terminado cuando**: ZËO calcula IVA 19 %; JB queda en 0; número repetido → error claro.
- **Pruebas**: CA-06; número duplicado; normalización; varios documentos por proyecto.

### E5-2 Pantallas de facturación
- **Prioridad**: P1 · **Depende de**: E5-1 · Lista por mes de emisión y pestaña en la ficha del proyecto; anular documento.

---

## Etapa 6 — Recaudo y cartera

### E6-1 Registrar pago recibido
- **Módulo**: recaudos · **Prioridad**: P1 · **Depende de**: E5-1 · **Bloqueo**: 🔶 P-07 (base mínima de retenciones)
- **Descripción**: `registrar_recaudo(cliente, fecha, cuenta, valor, aplicaciones)`; sugiere retenciones; valida que cuadre y que no supere saldos; transaccional con bloqueo.
- **Terminado cuando**: CA-07 y CA-08 pasan.
- **Pruebas**: pago total con retenciones; parcial; un pago para varias facturas; sobrepago.

### E6-2 Cartera y alertas
- **Prioridad**: P1 · **Depende de**: E6-1 · **Bloqueo parcial**: 🔶 P-19 (umbral "por vencer")
- **Descripción**: selector `cartera(empresa, cliente, corte)` con saldo, días y edad (por vencer, 1–30, 31–60, 61–90, > 90); pantalla por cliente; pagados fuera de la vista y visibles en historial.
- **Terminado cuando**: la cartera de un cliente coincide con la suma de sus documentos pendientes.
- **Pruebas**: edades; documento pagado no aparece; filtro empresa.

### E6-3 Pantalla "Registrar pago"
- **Prioridad**: P1 · **Depende de**: E6-1 · Flujo de 3 pasos: cliente → marcar facturas → confirmar (con retenciones sugeridas). Objetivo RNF-01 (< 1 minuto).

### E6-4 Consolidado de cartera para el cliente
- **Prioridad**: P3 · Exportar a Excel/PDF el estado de cuenta de un cliente (formato P-25).

---

## Etapa 7 — Rentabilidad, IVA y tablero

### E7-1 App `reportes` y rentabilidad
- **Prioridad**: P1 · **Depende de**: E4-1, E5-1
- **Descripción**: crear app `reportes` (sin modelos); selectores de rentabilidad por proyecto y agregada (cliente, mes, empresa); pestaña en la ficha y pantalla de rentabilidad.
- **Terminado cuando**: CA-09; los agregados suman los proyectos.
- **Pruebas**: margen con y sin costos; agregados.

### E7-2 Control de IVA
- **Prioridad**: P1 · **Depende de**: E6-1 · **Bloqueo**: 🔶 P-17
- **Descripción**: por mes de emisión: IVA facturado, recibido, por recibir. Solo ZËO.
- **Pruebas**: documentos de varios meses; pagos parciales según la regla acordada.

### E7-3 Tablero de inicio
- **Prioridad**: P1 · **Depende de**: E4-3, E6-2, E7-1, E7-2
- **Descripción**: tarjetas e "requiere atención" (`UX_UI.md` §4).
- **Terminado cuando**: CA-10; carga en < 2 s.

### E7-4 Prueba del flujo completo
- **Prioridad**: P1 · **Depende de**: E7-3
- **Descripción**: prueba de integración backend que recorre todo el flujo; opcional Playwright para el navegador.
- **Terminado cuando**: la prueba pasa y Johan valida el flujo en la revisión semanal (CA-12 con su mamá).

---

## Etapa 8 — Migración de los Excel 2026 🔶 (P-01, P-02, P-03, P-04, P-26, P-29)

### E8-1 Reglas de limpieza como funciones probadas
- **Archivos**: `backend/apps/migracion/limpieza.py` (portar desde `tools/importador_v1/`), `tests/test_limpieza.py`.
### E8-2 Comando `importar_excel` (ensayo y aplicar, idempotente, reporte)
- **Pruebas**: Excel sintético; idempotencia.
### E8-3 Cuadre y revisión con Johan (`DATA_MIGRATION.md` §5)

---

## Etapas posteriores (P3)

| Tarea | Resumen | Bloqueo |
|---|---|---|
| E9-1 PDF de cotización con logo y condiciones | Plantilla HTML → PDF (librería a decidir) | P-16 |
| E9-2 Envío por correo | SMTP / proveedor de correo | P-15 |
| E10-1 App `egresos` | Egresos con categoría; gastos fijos | P-21 |
| E11-1 Despliegue | Hosting, dominio, HTTPS, estáticos, respaldos, `django-axes`, monitoreo | P-05, P-06, P-28 |
| E11-2 Datos sensibles de proveedores | Endpoint con permiso propio, cifrado si se decide | P-22 |
| E12-1 Inventario | Equipos y checklist por cotización | D-03 |
| E13-1 Cruce DIAN | Importar documentos electrónicos y comparar | Futuro |
| E13-2 Google Calendar | Sincronización | P-14 |
