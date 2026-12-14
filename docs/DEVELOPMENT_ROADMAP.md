# Plan de desarrollo

Desarrollo en **etapas pequeñas y verificables**. Cada etapa termina con algo que Johan puede ver en la revisión
semanal. No se empieza una etapa sin cerrar la anterior (salvo que se indique que pueden ir en paralelo).
Toda tarea cumple además la **Definición de Terminado** de `TESTING.md` §4.

Prioridad: **P1** = necesaria para el flujo completo de la primera versión · **P2** = primera versión, puede
esperar a final de etapa · **P3** = posterior.

Estado: ✅ hecho · 🧪 construido, falta correr la verificación completa (`check`) · 🔶 bloqueado por decisión · ⬜ pendiente.

## Resumen de etapas

| Etapa | Objetivo | Resultado visible | Bloqueos |
|---|---|---|---|
| 0 | Base técnica | Login, menú, modelos y migraciones, pruebas | — ✅ |
| 1 | Clientes, proveedores y componentes base | Crear/buscar clientes y proveedores; filtro ZËO/JB | — ✅ |
| 2 | Cotizaciones | Cotizar con ítems y totales; aprobar; versiones | P-08, P-09 (construida 🔶; día de viaje D-31 y versiones D-32 hechos) |
| 3 | Proyectos y calendario | Proyecto creado desde la cotización; calendario; estados | — ✅ (E3-4 hecha con D-20) |
| 4 | Costos y cuentas por pagar | Costos por proyecto; pagos a proveedores | P-34; A-08, A-13 para migrar |
| 5 | Facturación | Registrar facturas y cuentas de cobro; factura que cubre varios trabajos | — (P-10, P-24 resueltas: D-18, D-15); A-02 hecho (D-26) |
| 6 | Recaudo y cartera | Registrar pagos; cartera con vencimientos y alertas | P-07 (P-19 resuelta: D-19); A-16 cobros sin documento y canjes |
| 7 | Rentabilidad, IVA y tablero | Flujo completo + tablero de 10 s | — (P-17 resuelta: D-28) |
| 8 | Migración de los Excel 2026 | Datos reales en la plataforma | P-35..P-51 (P-52, P-53 resueltas: D-33, D-34); necesita la etapa 10 |
| 9 | PDF y envío de cotización | PDF con logo, compartir por WhatsApp (D-29) | P-16 |
| **10** | **Egresos, gastos fijos y tesorería** | Registro de egresos, gastos fijos, préstamos y traslados | **Primera versión (D-21)**; P-48; A-07, A-09 aprobados (D-33) |
| 11 | Despliegue en la nube | Plataforma en el dominio | P-05 (P-06, P-28 resueltas: D-25, D-24) |
| 12 | Inventario | Equipos y checklist | D-03 |

**Primera versión funcional = etapas 1 a 7 y la 10** (el cliente pidió egresos y gastos fijos desde el inicio, D-21).
La etapa 8 (migración) va **después de la 10**, porque EGRESOS MES se migra completo. Antes de migrar se hacen los
ajustes de modelo aprobados (E8-0). Análisis de datos y plan: `../02_Analisis_datos_cliente/` (fuera del repositorio).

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

## Etapa 1 — Clientes, proveedores y componentes base ✅

| Tarea | Estado |
|---|---|
| E1-1 Componentes de interfaz base | ✅ |
| E1-2 Filtro global de empresa | ✅ |
| E1-3 Clientes y contactos | ✅ |
| E1-4 Proveedores | ✅ |
| E1-5 Catálogos de solo lectura | ✅ |

`scripts\check.ps1` completo pasa (63 pruebas backend, 33 frontend). Queda la revisión visual de Andrés/Johan
en el navegador (revisión semanal).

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

## Etapa 2 — Cotizaciones (construida; 🔶 reglas por confirmar)

| Tarea | Estado |
|---|---|
| E2-1 Servicio de cálculo | 🔶 hecho y probado; retenciones (P-08) aislada con `TODO`; total = cantidad × valor + 50 % por día de viaje (D-31); días normales informativos (T-27) |
| E2-2 Consecutivo | 🔶 hecho (`select_for_update` + restricción única); formato provisional `ZEO-2026-0001` hasta P-09 |
| E2-3 API de cotizaciones | ✅ |
| E2-4 Pantallas de cotización | ✅ (falta la prueba de uso "< 5 minutos" con Johan) |
| E2-5 Duplicar | ✅ |
| E2-6 Versiones después de aprobar (D-32) | ✅ «Ajustar» → `-v2`; al aprobar reemplaza a la anterior y actualiza el proyecto (T-45) |

Revisión con Andrés (2026-12-06): editor guiado en 4 pasos, fases con «La aprobó / La rechazó», documento
imprimible con logo y N.º (adelanta parte de E9-1, T-25) e historial con resumen y filtros.
`scripts\check.ps1` completo pasa (109 pruebas backend, 58 frontend). Al responderse P-08 y P-09 solo cambian
`retenciones_sumadas` y `prefijo_numero` en `backend/apps/cotizaciones/services.py` (y sus pruebas).

### E2-1 Servicio de cálculo de cotización
- **Módulo**: cotizaciones · **Prioridad**: P1 · **Depende de**: E1-5 · **Bloqueo**: 🔶 P-08 (fórmula de retenciones). Día de viaje resuelto (D-31)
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
- **Descripción**: crear/editar en borrador con ítems anidados (el servidor recalcula totales); listar con filtros (empresa, cliente, estado, mes, búsqueda); acciones `enviar`, `aprobar`, `rechazar`, `anular`. Solo se editan en borrador; una aprobada se cambia con `ajustar` (nueva versión, D-32).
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

### E2-6 Versiones de una cotización aprobada — ✅ (D-32, T-45)
- Acción `ajustar` (solo desde APROBADA, una versión abierta a la vez) → borrador `<número>-vN` con los mismos ítems.
  Al aprobarla: la anterior queda REEMPLAZADA y el mismo proyecto toma cotización, valor y desglose nuevos, en la misma
  transacción; falla si lo ya facturado supera el valor nuevo (T-46). Pantalla: botón «Ajustar (nueva versión)» y
  lista «Versiones». Pruebas: `apps/proyectos/tests/test_versiones.py`, `FasesCotizacion.test.tsx`.

---

## Etapa 3 — Proyectos y calendario

### E3-1 Aprobar cotización crea proyecto — ✅ (desglose sujeto a P-08; cambios posteriores con versiones: D-32)
- **Módulo**: cotizaciones/proyectos · **Prioridad**: P1 · **Depende de**: E2-3 · Una versión nueva aprobada
  actualiza el proyecto existente en vez de crear otro (E2-6).
- **Descripción**: `aprobar(cotizacion)` en una transacción: estado + fecha, crea `Proyecto` (empresa, cliente, referencia, valor neto) y `ProyectoDesglose` agrupando ítems por categoría.
- **Archivos**: `backend/apps/cotizaciones/services.py`, `backend/apps/proyectos/services.py`.
- **Terminado cuando**: el desglose suma el valor neto; aprobar dos veces falla.
- **Pruebas**: integración aprobación → proyecto; idempotencia; desglose.

### E3-2 API y pantallas de proyectos — ✅
- **Prioridad**: P1 · **Depende de**: E3-1
- **Descripción**: lista con filtros (empresa, cliente, mes, estado, búsqueda), crear sin cotización, **ficha del proyecto** con pestañas (datos, desglose, programación; costos/facturas/pagos se llenan en etapas siguientes).
- **Terminado cuando**: buscar "rio septiembre" encuentra los proyectos de RIO de septiembre.
- **Pruebas**: filtros y búsqueda combinada; permisos.

### E3-3 Programación y calendario — ✅ (sin Google Calendar: P-14)
- **Prioridad**: P1 · **Depende de**: E3-2 · **Bloqueo parcial**: 🔶 P-14 (Google Calendar: no se integra en esta etapa)
- **Descripción**: agregar días a un proyecto; endpoint por rango de fechas; vista de calendario mensual.
- **Terminado cuando**: los días agendados aparecen en el mes correcto y enlazan a la ficha.
- **Pruebas**: endpoint por rango; Vitest del calendario (render de eventos).

### E3-5 Calendario como base: crear y editar trabajos desde ahí — ✅ (RF-36, T-33)
- Panel «Agendar un trabajo» (nuevo sin cotización, o días para un proyecto existente) desde el «+» de cada día;
  panel del trabajo (mover, cambiar horas, quitar el día; datos básicos y valor si no viene de cotización).

### E3-6 Recordatorio diario y «Su día» — ✅ (RF-37, T-34, T-35; solo dentro de la plataforma por decisión D-10)
- `/programacion/agenda/`, página «Su día» en Inicio, campana, aviso diario y botón «Escuchar».

### E3-4 Estados del proyecto — ✅ (D-20, T-47)
- Estados programado → **en curso** → realizado / cancelado (A-14: `EN_CURSO` agregado, migración sin borrar datos).
  Acciones `iniciar`, `realizar`, `cancelar` (con confirmación; no si hay facturas vigentes) y `reabrir` (corregir);
  botones en la ficha del proyecto y pestaña «En curso» en la lista. Pruebas: `apps/proyectos/tests/test_estados.py`.

### Calendario: vistas, estados, lugar y festivos — ✅ (T-62)
- Mes / Semana / Día con «Hoy», color por estado con leyenda, detalle al pasar el mouse (cliente, lugar, hora),
  campo `lugar`, festivos de Colombia calculados por código (`lib/festivos.ts`, pruebas 2025–2027) con aviso al agendar.

---

## Etapa 4 — Costos y cuentas por pagar

### E4-1 Costos del proyecto — ✅ (T-36)
- **Módulo**: costos · **Prioridad**: P1 · **Depende de**: E3-2, E1-4
- **Descripción**: CRUD de costos en la ficha del proyecto; acción "sugerir desde la cotización" (ítems con proveedor y costo estimado). Empresa del costo = empresa del proyecto.
- **Archivos**: `backend/apps/costos/{services,serializers,views,urls}.py`, `features/costos/*`.
- **Terminado cuando**: los costos sugeridos coinciden con los ítems; la ficha muestra total de costos.
- **Pruebas**: sugerencia; validación de empresa; permisos.

### E4-2 Pagos a proveedores con aplicación — ✅ (T-37, T-38)
- **Prioridad**: P1 · **Depende de**: E4-1
- **Descripción**: `registrar_pago_proveedor(proveedor, fecha, cuenta, aplicaciones)` transaccional; el valor del pago = Σ aplicaciones (lo calcula el sistema, RF-04) y ninguna supera el saldo del costo (`select_for_update`). Anular pago (solo Administrador) devuelve los saldos.
- **Terminado cuando**: un pago que cubre dos costos los deja en 0; un sobrepago falla con mensaje claro.
- **Pruebas**: CA-05; sobrepago; pago parcial; concurrencia básica.

### E4-3 Cuentas por pagar — ✅ (🔶 P-34 vencimiento sin días de crédito; umbral de 7 días confirmado, D-19; T-39)
- **Prioridad**: P1 · **Depende de**: E4-2
- **Descripción**: selector `cuentas_por_pagar(empresa, proveedor, corte)` con saldo, vencimiento y días vencidos; pantalla por proveedor con consolidado del periodo y botón "pagar seleccionados".
- **Terminado cuando**: el consolidado de un proveedor en un mes coincide con la suma manual.
- **Pruebas**: vencimiento con y sin días de crédito; filtro empresa.

---

## Etapa 5 — Facturación

### E5-1 Registrar documento de cobro — ✅ (🔶 P-07 retenciones esperadas; plazo 30 días y tipo/IVA por empresa confirmados: D-18, D-15; T-41)
- **Módulo**: facturacion · **Prioridad**: P1 · **Depende de**: E3-2 · Reglas confirmadas por D-18 y D-15 (`TODO` quitados). **Varios proyectos por documento (D-26, A-02) ✅**: casilla «Esta factura cubre también otros trabajos de este cliente» con el valor de cada uno; lo facturado de cada trabajo sale del reparto (T-44). Pruebas: `apps/facturacion/tests/test_reparto.py`.
- **Descripción**: `registrar_documento(proyecto, tipo, numero, fecha_emision, subtotal)`; IVA según empresa; vencimiento = emisión + plazo del cliente (o por defecto); retenciones esperadas; normaliza número (ZEO124, CC005).
- **Terminado cuando**: ZËO calcula IVA 19 %; JB queda en 0; número repetido → error claro.
- **Pruebas**: CA-06; número duplicado; normalización; varios documentos por proyecto.

### E5-2 Pantallas de facturación — ✅ (`/facturacion` por mes, sección en la ficha del proyecto, anular desde el panel de movimientos)
- **Prioridad**: P1 · **Depende de**: E5-1 · Lista por mes de emisión y pestaña en la ficha del proyecto; anular documento.

### E5-3 Cargar el .zip de la factura electrónica de la DIAN — ✅ (9-dic-2026, T-53)
- **Prioridad**: P1 · **Depende de**: E5-1, E5-2 · Pedido por Andrés: la administradora carga el .zip (PDF + XML) y
  el formulario se llena solo; lo que no cuadre con la plataforma bloquea el registro (RN-06b).
- **Ampliado (9-dic-2026, T-55, D-40)**: .xml suelto, tolerancias de la DIAN, revisiones automáticas (ambiente de
  pruebas, CUFE, otros impuestos, varias tarifas, DV, resolución, observaciones) y **carga masiva** de un .zip con
  muchas facturas («Cargar varias facturas»).
- **Pendiente (decisión de Andrés)**: guardar el PDF y el XML (P-88); notas crédito/débito; P-84 a P-87.

---

## Etapa 6 — Recaudo y cartera

### E6-1 Registrar pago recibido — ✅ (🔶 P-07: las retenciones sugeridas son provisionales; T-42)
- **Módulo**: recaudos · **Prioridad**: P1 · **Depende de**: E5-1 · **Bloqueo**: 🔶 P-07 (base mínima de retenciones)
- **Descripción**: `registrar_recaudo(cliente, fecha, cuenta, valor, aplicaciones)`; sugiere retenciones; valida que cuadre y que no supere saldos; transaccional con bloqueo.
- **Terminado cuando**: CA-07 y CA-08 pasan.
- **Pruebas**: pago total con retenciones; parcial; un pago para varias facturas; sobrepago.

### E6-2 Cartera y alertas — ✅ dentro de E6-5 (umbral 7 días, D-19)
- **Prioridad**: P1 · **Depende de**: E6-1 · Umbral "por vencer" = 7 días (D-19; quitar el `TODO(P-19)`)
- **Descripción**: selector `cartera(empresa, cliente, corte)` con saldo, días y edad (por vencer, 1–30, 31–60, 61–90, > 90); pantalla por cliente; pagados fuera de la vista y visibles en historial.
- **Terminado cuando**: la cartera de un cliente coincide con la suma de sus documentos pendientes.
- **Pruebas**: edades; documento pagado no aparece; filtro empresa.

### E6-3 Pantalla "Registrar pago" — ✅ (`PanelRecaudo`: cliente → marcar facturas con dinero y retenciones sugeridas → registrar; falta medir RNF-01 con la usuaria)
- **Prioridad**: P1 · **Depende de**: E6-1 · Flujo de 3 pasos: cliente → marcar facturas → confirmar (con retenciones sugeridas). Objetivo RNF-01 (< 1 minuto).

### E6-4 Consolidado de cartera para el cliente
- **Prioridad**: P3 · Exportar a Excel/PDF el estado de cuenta de un cliente (formato P-25).

### E6-5 Centro de control financiero (Cartera) — ✅ fases 1–5 construidas (RF-66..RF-69, RF-74, RF-75, T-40; 🔶 P-34). Ver `MODULES.md` (reportes)
- **Prioridad**: P1 · **Depende de**: E4-3 (por pagar, hecho), E5-1 y E6-1 (por cobrar) · **Bloqueo parcial**: 🔶 P-34
- **Prototipo**: `docs/prototipos/cartera/` (también como artifact de diseño). Datos de ejemplo inventados.
- **Distribución**: un solo módulo «Cartera» con tres vistas: **Resumen** (consolidado), **Por cobrar · me deben**,
  **Por pagar · debo**. Una barra de filtros arriba (empresa, periodo, estado, rango de mora, búsqueda de cliente /
  proveedor / proyecto) que actualiza tarjetas, gráficos y tablas a la vez.
- **Fases** (cada una con pruebas y `check.ps1` verde):
  1. Backend `reportes`/selectores: `posicion_financiera()` (le deben, debe, vencido, por vencer, edades) y
     `flujo_mensual()` (recaudado vs pagado por mes), sin duplicar los saldos de `costos` y `recaudos`.
  2. Vista «Por pagar» = mover `CostosPage` dentro de Cartera (se reutiliza todo lo de E4) + edades, top y días de mora.
  3. Vista «Por cobrar» (cuando existan E5-1 y E6-1) con el mismo esqueleto y el panel de movimientos.
  4. Vista «Resumen»: tarjetas, flujo mensual, edades comparadas, «Requiere atención» y mayores saldos.
  5. Filtros combinados en la URL, profundizar desde gráficos (tocar una franja filtra la tabla), «Su día» con ambos lados.
- **Gráficos**: SVG propio con los componentes del proyecto (sin dependencia nueva salvo aprobación), con título,
  leyenda, cifras visibles y tabla equivalente (accesibilidad).
- **Terminado cuando**: las cifras de las tarjetas = suma de las tablas con los mismos filtros; los vencidos y días de
  mora coinciden con las fechas; los filtros cambian todo a la vez.

---

## Etapa 7 — Rentabilidad, IVA y tablero

### E7-1 App `reportes` y rentabilidad ✅ (T-59)
- **Prioridad**: P1 · **Depende de**: E4-1, E5-1
- **Descripción**: crear app `reportes` (sin modelos); selectores de rentabilidad por proyecto y agregada (cliente, mes, empresa); pestaña en la ficha y pantalla de rentabilidad.
- **Terminado cuando**: CA-09; los agregados suman los proyectos.
- **Pruebas**: margen con y sin costos; agregados.
- **Hecho (2026-12-11)**: `apps/reportes/rentabilidad.py`, `/api/v1/rentabilidad/` y `/api/v1/rentabilidad/proyectos/{id}/`, pantalla `/rentabilidad` y tarjeta «Cuánto deja» en la ficha del trabajo. 🔶 P-90 (IVA de compras) aislado en `costo_que_cuenta()`.

### E7-2 Control de IVA 🔶 (cubierto por T-67, control tributario; espera P-91)
- **Prioridad**: P1 · **Depende de**: E6-1 · P-17 resuelta (D-28)
- **Descripción**: por mes de emisión: IVA facturado, recibido, por recibir. Solo ZËO. El reparto del IVA en un pago
  parcial se elige al registrar el pago: todo al primer pago o al final (pago que financia el proyecto).
- **Pruebas**: documentos de varios meses; pagos parciales según la regla acordada.
- **Hecho (2026-12-11, T-67)**: app `tributario` y pantalla `/impuestos` (Control tributario): IVA generado, recibido,
  por cobrar, descontable y estimado por periodo legal; retenciones a favor y por pagar; otros impuestos según el
  perfil; reservas; calendario oficial DIAN 2026 por NIT; histórico; simulador; Excel e informe PDF. Queda 🔶 por los
  datos que debe confirmar la contadora y las reglas «por validar» (P-91).

### E7-3 Tablero de inicio
- **Prioridad**: P1 · **Depende de**: E4-3, E6-2, E7-1, E7-2
- **Descripción**: tarjetas e "requiere atención" (`UX_UI.md` §4).
- **Terminado cuando**: CA-10; carga en < 2 s.

### E7-4 Prueba del flujo completo
- **Prioridad**: P1 · **Depende de**: E7-3
- **Descripción**: prueba de integración backend que recorre todo el flujo; opcional Playwright para el navegador.
- **Terminado cuando**: la prueba pasa y Johan valida el flujo en la revisión semanal (CA-12 con su mamá).

---

## Etapa 10 — Egresos, gastos fijos y tesorería (primera versión, D-21)

Va antes de la migración (etapa 8). Requiere aprobar A-07 y A-09 (P-52); reglas en
`../02_Analisis_datos_cliente/AJUSTES_MODELO_DATOS.md`.

### E10-1 App `egresos`: egresos con categoría ✅ (9-dic-2026, T-51; 🔶 P-48 solo la categoría de retiros)
- **Prioridad**: P1 · Egreso = fecha, empresa, cuenta, tercero, categoría, valor, concepto (nada se borra: anular).
  Categorías a partir de EGRESOS MES: impuestos, nómina, contabilidad, servicios, arriendo, compras, créditos,
  retiros personales (P-48). Los pagos a proveedores siguen en `costos` (no se duplican).
- Hecho: modelos, migraciones (`egresos 0001`, `0002` categorías), servicio, API, admin, pantalla `/egresos` y 30
  pruebas (25 backend, 5 frontend).
### E10-2 Gastos fijos planeados ✅ (9-dic-2026, T-52)
- **Prioridad**: P1 · Gasto fijo por categoría y mes (planeado) frente al egreso real.
- Hecho: `GastoFijo`, `GastoFijoMes`, `Egreso.gasto_fijo` (migración `egresos 0003`, solo agrega), preparar y ajustar
  el mes, planeado vs pagado con atrasados, pestaña «Gastos fijos del mes». 25 pruebas (22 backend, 3 frontend).
### Facturas de proveedores por XML en Egresos ✅ (9-dic-2026, T-56; 🔶 P-89 retención automática, P-90 IVA de compras)
- Pedido de Andrés: «Registrar egresos» carga uno o varios XML de compra (o registra a mano); cada factura va a
  «Facturas por pagar» (gasto de la empresa) o es el costo de un trabajo; el proveedor se crea solo; categoría de la
  última vez; pago con retención. `FacturaEgreso`, `Egreso.factura`/`retencion` (migración `egresos 0004`, solo
  agrega). 17 pruebas nuevas (14 backend, 3 frontend).
### E10-3 Movimientos de tesorería
- **Prioridad**: P1 · Préstamos recibidos y sus intereses, aportes, traslados entre cuentas (A-07): no son ventas ni gastos de operación.
### E10-4 Cartera y tablero con egresos ✅ (11-dic-2026, T-58)
- **Prioridad**: P2 · «Salió» y el flujo mensual incluyen egresos (hoy solo pagos a proveedores, T-43). Incluye sumar
  las facturas de proveedores por pagar (T-56) en Cartera › Por pagar.
- Hecho: «Por pagar» suma las facturas de Egresos (origen EGRESO, se pagan con un egreso desde Cartera), el flujo
  «Salió» suma los egresos, y la proyección, las alertas y el ranking las incluyen. 5 pruebas nuevas (4 backend,
  1 frontend). El tablero de Inicio con cifras sigue en la etapa 7.

---

## Etapa 8 — Migración de los Excel 2026 🔶 (P-35..P-53; P-01..P-04, P-26, P-29 resueltas)

Plan, staging y validaciones: `../02_Analisis_datos_cliente/` (`PLAN_MIGRACION.md`, `datos_intermedios/`).
Lo marcado "por revisar" también se importa, con su motivo (D-16).

### E8-0 Ajustes de modelo para migrar ✅ (8-dic-2026)
- **Prioridad**: P1 · A-02 (documento con varios proyectos, D-26) ✅ hecho en E5-1. Brechas B-1…B-9 del diseño del
  ETL (`docs/etl/DATA_MODEL_REVIEW.md`, D-36) ✅: origen de importación en terceros, recaudos y pagos (B-1/A-01),
  unicidad solo para facturas y cuentas de cobro repetidas con confirmación (B-2/A-06, D-37), recaudo con medio y
  cobro sin documento (B-3/A-16, T-48), retenciones a proveedores (B-4/A-08), empresa que paga (B-5/A-13),
  `reemplazado_por` (B-7/A-03), `core.MarcaRevision` (B-8/A-17) y por pagar "por confirmar" (B-9, T-49). Migraciones
  no destructivas y reversibles (`*_0003`), 44 pruebas nuevas. `VinculoCarga` (resto de B-1) va con la app
  `migracion` (E8-1/E8-2). **Pantallas ✅ (11-dic-2026, T-60)**: confirmación de cuenta de cobro repetida,
  cobros en efectivo/canje y de trabajos sin documento, empresa que paga en el costo, retenciones al pagar a un
  proveedor, "por confirmar" en Cartera (con «se le sigue debiendo» y resolución automática al pagarlo completo) y
  reemplazo al anular una factura.

### E8-1 Reglas de limpieza como funciones probadas ✅ (8-dic-2026)
- Hechas dentro del ETL (etapa 3 de `docs/etl/MIGRATION_PLAN.md`): `backend/apps/migracion/reglas/` (texto, dinero,
  fechas, documentos, catálogo, retenciones, enlace costo ↔ trabajo), funciones puras con `tests/test_reglas.py`. No
  se portó el importador v1: sus supuestos (p. ej. "hasta 11 % = retenciones") los reemplazan R-P3 y R-G2.
### E8-2 ETL: extracción, transformación, validación, carga y reversión ✅ (8-dic-2026)
- App `migracion` y 9 comandos `etl_*` (`docs/etl/ETL_EXECUTION_GUIDE.md`) en lugar de un solo `importar_excel`:
  ensayo por defecto, carga definitiva con compuertas y respaldo, idempotencia por clave natural, reversión.
  93 pruebas con libros sintéticos. Pendientes para el piloto: controles C-08, C-10, C-14, C-15 y reglas de
  `ETL_TRANSFORMATION_RULES.md` §10. P-78 y P-79 resueltas (D-38, D-39): tarifas de 2025, factura DIAN, retención
  a proveedores 4 % / 6 % y control C-16 contra el formulario 350; esperan respuestas de la contadora (P-80..P-82). Antes de recargar una versión corregida de un Excel: emparejar
  filas por contenido (`ETL_ARCHITECTURE.md` §10).
### E8-3 Piloto en la base de ensayo y revisión con Johan ⬜
- Etapas 4 y 5 de `docs/etl/MIGRATION_PLAN.md`: corrida sobre los Excel reales en `zeo_migracion_ensayo`, reporte
  del piloto, homologaciones y decisiones con el cliente.

---

## Etapas posteriores (P3)

| Tarea | Resumen | Bloqueo |
|---|---|---|
| E9-1 PDF de cotización con logo y condiciones | Plantilla HTML → PDF (librería a decidir); botón para compartir por WhatsApp (D-29) | P-16 |
| E9-2 Envío por correo | Correo de ZËO; menos prioritario que WhatsApp (D-29) | — |
| E11-1 Despliegue | Hosting, dominio, HTTPS, estáticos, respaldos, bloqueo tras más de 6 intentos (D-24), monitoreo | P-05 |
| E11-2 Datos sensibles de proveedores | Endpoint con permiso propio; se cargan solo con las autorizaciones de los proveedores (D-22) y con P-51 | P-51 |
| E11-3 Historial completo de cambios | Quién cambió qué valor y cuándo (D-23, A-15); librería a aprobar | Dependencia nueva |
| E13-3 Calendario suscribible | Enlace de solo lectura para ver la programación en Google Calendar del celular (D-30) | Aprobación |
| E12-1 Inventario | Equipos y checklist por cotización | D-03 |
| E13-1 Cruce DIAN | Importar documentos electrónicos y comparar | Futuro |
| E13-2 Google Calendar | Sincronización | P-14 |
