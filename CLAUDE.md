# CLAUDE.md — Guía principal del proyecto ZËO

Lee este archivo completo antes de cualquier cambio importante. Para el detalle, consulta `docs/`.
Idioma de trabajo: **español** (código de dominio, mensajes al usuario, documentación y commits).

## 1. Qué es esto

**ZËO SAS** es una empresa de fotografía publicitaria en Bogotá (dueño: Johan). Algunos trabajos los factura Johan
como **persona natural ("JB")**. Hoy todo se lleva en Excel con mucha doble digitación. Esta plataforma web
reemplaza esos Excel con un flujo conectado:

**Cliente → Cotización → Aprobación → Proyecto → Programación → Costos → Facturación → Recaudo → Rentabilidad**

La usuaria diaria es la mamá de Johan (no técnica): la interfaz debe ser "solo dar clics".
Contexto completo: `docs/BUSINESS_CONTEXT.md` y `docs/BUSINESS_PROCESSES.md`.

## 2. Arquitectura y tecnologías (no cambiar sin consultar)

- **Backend**: Python 3.12+, Django 5.2 LTS, Django REST Framework, django-filter, drf-spectacular. `backend/`
- **Base de datos**: PostgreSQL 16 (también en pruebas). Conexión por `DATABASE_URL` en `.env`.
- **Frontend**: React 19 + TypeScript, Vite, Tailwind CSS 4, React Router, TanStack Query. `frontend/`
- **Autenticación**: sesión de Django (cookie HttpOnly) + CSRF. El frontend usa siempre `src/api/client.ts`.
- **Pruebas**: pytest + pytest-django + factory-boy; Vitest + Testing Library. **Lint**: ruff, oxlint.
- Detalle y justificación: `docs/ARCHITECTURE.md`.

## 3. Estructura

```text
backend/config/settings/{base,dev,test,prod}.py   configuración por entorno
backend/apps/<modulo>/                            core, catalogos, terceros, cotizaciones, proyectos,
                                                  costos, facturacion, recaudos, egresos, reportes, tributario,
                                                  migracion
   models.py · services.py · selectors.py · serializers.py · views.py · urls.py · admin.py · tests/
frontend/src/{api,app,components,features/<modulo>,lib,pages}
docs/            documentación (actualizar siempre)
scripts/         setup.sh/.ps1, check.sh/.ps1, crear_base_local.ps1 (PostgreSQL instalado en Windows)
tools/           generar_diccionario.py, importador_v1/ (solo referencia)
data/            Excel reales y respaldos — ignorado por Git
```

Dependencias entre módulos en un solo sentido: `core → catalogos → terceros → cotizaciones → proyectos →
{costos, facturacion → recaudos} → reportes`. Un módulo nunca importa de uno posterior.

## 4. Reglas al programar

1. **Reglas de negocio en `services.py`** (escritura, con `transaction.atomic`) y **consultas complejas en
   `selectors.py`**. Las vistas solo validan, llaman al servicio y responden. Los modelos no cruzan tablas.
2. **Dinero**: siempre `Decimal` y `DecimalField(max_digits=14, decimal_places=2)`. Nunca `float`.
   Los totales los calcula el backend; el frontend puede mostrar vista previa pero manda el valor del servidor.
   La API envía montos como texto decimal. En pantalla, usar `formatoPesos()` y `formatoFecha()`.
3. **Todo registro de negocio tiene empresa** (ZEO/JB) y hereda de `apps.core.models.ModeloBase`.
   Las listas aceptan `?empresa=`.
4. **Porcentajes tributarios** solo desde `ParametroTributario` (con vigencia); nunca 0.19 o 0.04 escritos en el código.
5. **Saldos calculados, no guardados** (cartera, por pagar). Pagos con tablas de aplicación.
6. **No borrar datos de negocio**: anular (`estado`) o desactivar (`activo`). FKs con `PROTECT`.
7. Nombres de dominio en español (`Cotizacion`, `valor_neto`, `/api/v1/cotizaciones/`); sin tildes en identificadores.
8. API REST en `/api/v1/`, recursos en plural; acciones de negocio como `@action` (`/cotizaciones/{id}/aprobar/`).
9. Frontend: un módulo = una carpeta en `features/`; datos del servidor con TanStack Query; colores solo de los
   tokens de `src/index.css`; textos en español sencillo (ver `docs/UX_UI.md`).
10. Cambios pequeños y verificables, una tarea del roadmap a la vez. No construir módulos fuera del plan.

## 5. Base de datos

- Los modelos son la fuente de verdad. Todo cambio: `models.py` → `python manage.py makemigrations` → revisar el
  archivo generado → `migrate` → `pytest --create-db`.
- Reglas críticas también como restricciones en la base (`UniqueConstraint`, `CheckConstraint`), con prueba.
- Datos iniciales con migraciones `RunPython` idempotentes y reversibles.
- Al cambiar un modelo: regenerar el diccionario (`cd backend && python ../tools/generar_diccionario.py`) y
  actualizar `docs/DATABASE.md`.
- **Consultar antes** de cualquier migración que borre o renombre columnas/tablas o cambie tipos de datos.

## 6. Seguridad (detalle: `docs/SECURITY.md`)

- Nunca escribir secretos en el código, en docs ni en commits. Todo en `.env`; documentar variables nuevas en `.env.example`.
- **Nunca** leer, copiar ni usar datos reales de `Proveedores.xlsx` ni de `data/` en código, pruebas, semillas o docs.
  Para pruebas, datos inventados con factory-boy.
- Toda vista nueva con permisos explícitos (`PermisosDeModelo` o más estricto). Nada público salvo salud y login.
- Datos sensibles de proveedores solo con permiso `terceros.view_proveedordatossensibles` y endpoint propio.
- No desactivar CSRF ni relajar cookies/HTTPS en `prod.py`.

## 7. Pruebas

- Antes de dar algo por terminado: `./scripts/check.sh` (Windows: `scripts\check.ps1`) debe pasar completo.
- Mientras se trabaja: `cd backend && pytest apps/<modulo>` y `cd frontend && npm test`.
- Toda regla de dinero lleva prueba de servicio con casos borde; todo endpoint, prueba de permisos por rol.
- Nunca saltar ni desactivar una prueba para avanzar. Estrategia completa: `docs/TESTING.md`.

## 8. Documentación que debes mantener

| Si cambias… | Actualiza |
|---|---|
| Un modelo o migración | `docs/DATABASE.md` (diccionario regenerado) |
| Un módulo, endpoint o pantalla | `docs/MODULES.md` (estado), `frontend/src/app/modulos.ts` (`construido`) |
| Una regla de negocio | `docs/BUSINESS_PROCESSES.md` y la prueba correspondiente |
| Una decisión (o se resuelve una pendiente) | `docs/DECISIONS.md` |
| Dependencias, comandos o variables de entorno | `README.md`, `requirements/*.txt`, `.env.example` |
| Avance de una tarea | `docs/DEVELOPMENT_ROADMAP.md` (estado) y `docs/PROGRESS.md` (entrada nueva) |

## 9. Decisiones que NO puedes tomar sin consultar a Andrés

- Cualquier pregunta abierta **P-xx** de `docs/DECISIONS.md`. Si una tarea depende de una (🔶 en el roadmap),
  implementa lo que no dependa de ella, deja la regla aislada en una función con un `TODO(P-xx)` y pregunta.
  **Nunca presentes un supuesto como hecho.**
- Cambiar el stack, agregar un servicio externo, o una dependencia nueva importante.
- Cambiar fórmulas de dinero o impuestos, estados de documentos o reglas de cartera.
- Migraciones destructivas, borrar datos, tocar datos reales o producción.
- Cambiar roles/permisos o cualquier cosa de `SECURITY.md`.
- Agregar módulos o funcionalidades que no estén en `docs/REQUIREMENTS.md`.

## 10. Cómo registrar avances y pendientes

Al terminar cada tarea (o al final de la sesión):
1. Marcar el estado en `docs/DEVELOPMENT_ROADMAP.md` (✅ / 🔶 / ⬜).
2. Agregar una entrada arriba en `docs/PROGRESS.md`: fecha, tarea, qué se hizo, verificación ejecutada, pendientes.
3. Nuevas dudas → `docs/DECISIONS.md` como P-xx (siguiente número libre), con contexto y qué afecta.
4. Commit con mensaje en español: `<modulo>: <qué cambió> (E<etapa>-<n>)`.

## 11. Comandos

```bash
# Instalación (una vez)
./scripts/setup.sh                         # Windows: scripts\setup.ps1
# Backend
cd backend && source .venv/bin/activate    # Windows: .venv\Scripts\Activate.ps1
python manage.py runserver                 # http://localhost:8000  (admin en /admin, API docs en /api/docs/)
python manage.py makemigrations && python manage.py migrate
python manage.py configurar_roles
pytest                                     # pytest --create-db tras cambiar migraciones
ruff check . && ruff format .
# Frontend
cd frontend && npm run dev                 # http://localhost:5173 (proxy a Django)
npm test · npm run typecheck · npm run lint · npm run build
# Todo
./scripts/check.sh
```

## 12. Estado actual

Etapas 0 y 1 terminadas (✅). Etapa 2 (cotizaciones) construida y revisada con Andrés; 🔶 esperando P-08 y P-09
(solo tocan `retenciones_sumadas` y `prefijo_numero` en `apps/cotizaciones/services.py`). Día de viaje al 50 %
(D-31) y versiones de una aprobada con «Ajustar» (D-32, E2-6) hechos. Etapa 3 (proyectos y calendario) ✅:
E3-1..E3-6, con estados programado / en curso / realizado / cancelado (E3-4, D-20). Etapa 4 (costos y cuentas por
pagar): E4-1..E4-3 ✅, con reglas provisionales aisladas en `apps/costos/selectors.py` (🔶 P-34 vencimiento sin días
de crédito). Etapa 5 (facturación) y etapa 6 (recaudos): E5-1, E5-2, E6-1..E6-3 ✅ (🔶 P-07 aislada en
`apps/facturacion/services.py`). Un documento puede cubrir varios trabajos del mismo cliente (D-26): lo facturado de
un proyecto sale de `DocumentoCobroProyecto` (reparto), nunca del subtotal del documento. **Cartera** (E6-5, T-40) es
el centro de control: app `reportes` (sin tablas, solo lee costos/facturación/recaudos), `/cartera` con Resumen, Por
cobrar, Por pagar e historial; «Costos y pagos» quedó dentro (`/costos` redirige). Reglas de vencimiento comunes en
`apps/core/vencimientos.py` (D-19). Gráficos propios en `frontend/src/components/graficos/`.
E5-3 ✅ (T-53): «Cargar el .zip de la DIAN» lee el XML (`apps/core/dian.py`, compartido con egresos) y llena el registro de la
factura; lo que no cuadra bloquea. T-55: también .xml suelto, tolerancias de la DIAN (D-40: IVA ±5, total ±2) y un solo botón «Registrar facturas» para uno o varios archivos (`RegistrarFacturas.tsx`); si falta el cliente o el trabajo, se crean solos al registrar (D-41). El PDF/XML no se guardan (P-88).
**Rediseño visual** (T-54, `docs/UI_AUDITORIA.md`): tokens nuevos, iconos Lucide solo vía `Icono.tsx`, botón
principal, notificaciones con `notificar()`, `Pestanas`, esqueletos y menú agrupado con cajón en el celular.
Identidad «blanco y negro» con fuente Archivo (T-61); menú lateral blanco con el activo en negro (T-63,
`app/Navegacion.tsx`). Patrones y componentes en `docs/UX_UI.md` §3–§6.
**Calendario** (T-62): Mes/Semana/Día, color por estado, `Programacion.lugar`, festivos de Colombia por código en
`frontend/src/lib/festivos.ts` (solo avisan). **Facturación** (T-64): detalle en panel amplio y pago de una factura en el mismo panel (`DetalleFactura`, `PagoFactura`), estado en blanco y negro (`estadoFactura.ts`). **Auditoría** (T-65): errores de sesión con `codigo` y regreso a la misma pantalla, límite de ingresos (D-24), `ErrorCarga` en toda carga, módulos con carga diferida y `signoDecimal` para montos con signo. **Revisión UX** (T-66): estado a la vista (`resumen` del encabezado), filtros plegables en el celular. **Celular primero** (T-69): reglas adaptables en la base de `index.css` (rejilla con `min-width: 0`, `area-tactil`, `sr-only` seguro), cajón del menú hasta 1023 px; toda pantalla se revisa de 320 a 1366 px (`docs/UX_UI.md` §6). (`check.ps1` pasa: 617 backend, 194 frontend, T-67). **Ayuda contextual** (T-57, `docs/UX_UI.md` §7): explicaciones en un ⓘ (`components/Ayuda.tsx`, `ayuda` de los campos, `descripcion` del encabezado) o en la «Guía» del módulo (`app/guias.ts`); solo `nota` y los avisos quedan visibles. Todo módulo nuevo agrega su guía.
**Etapa 10** (egresos, D-21): E10-1 ✅ app `egresos` (`CategoriaEgreso`, `Egreso`, `/egresos`, T-51; depende de core,
catalogos y terceros, no de costos: los pagos de costos de trabajos siguen en costos). E10-2 ✅ gastos fijos
(`GastoFijo`, `GastoFijoMes`, `Egreso.gasto_fijo`; lo pagado se calcula, T-52). T-56 ✅: «Registrar egresos» carga
XML de proveedores (o a mano): `FacturaEgreso` por pagar o costo de un trabajo (`apps/egresos/compras.py`, única
parte de egresos que importa de costos/proyectos), proveedor creado solo, pago con `Egreso.factura` y `retencion`
(🔶 P-89, P-90). E10-4 ✅ (T-58): Cartera › Por pagar suma las facturas de Egresos (`origen`) y «Salió» suma los egresos. Falta E10-3 (tesorería). 🔶 P-48 solo afecta la categoría «Retiros personales».
**Control tributario** (T-67, cubre E7-2, 🔶 P-91): app `tributario` (solo lee facturación, recaudos, costos y egresos;
nadie depende de ella), `/impuestos`. Tarifas, umbrales y UVT solo del motor de reglas `apps/tributario/reglas.py`
(`ReglaTributaria` con vigencia, fuente y estado; lo no confirmado queda POR_VALIDAR y se muestra así); fechas del
calendario oficial DIAN por NIT (`VencimientoOficial`, migración 0002). Dos llaves de seguridad: permiso del módulo y
acceso por empresa (`acceso.py`); siempre una sola empresa.
**Idioma**: toda la plataforma le habla a la persona de **«tú»** (T-68), también los mensajes del backend.
**Rentabilidad** E7-1 ✅ (T-59): `apps/reportes/rentabilidad.py` (ganancia = `valor_neto` − costos vigentes; sin cancelados; mes del trabajo; 🔶 P-90 en `costo_que_cuenta`), `/rentabilidad` y tarjeta «Cuánto deja» en la ficha del trabajo.
**ETL de migración** (diseño en `docs/etl/`, aprobado D-36/D-37): etapa 2 = E8-0 ✅ (brechas B-1…B-9: marca
"por revisar" genérica `core.MarcaRevision` + `apps/core/revision.py`, cobro sin documento y medio del recaudo,
retenciones a proveedores, empresa que paga, unicidad solo de facturas, `reemplazado_por`, por pagar "por
confirmar"; reglas T-48, T-49). Sus pantallas ✅ (T-60): medio del pago y cobro de trabajos sin factura, empresa que paga, retenciones al pagar, «por confirmar» en Cartera (`/costos/{id}/confirmar-deuda/`), reemplazo al anular y número repetido. Etapa 3 del ETL ✅: app `migracion` (capas cruda →
staging → operativa, comandos `etl_*`, ensayo por defecto, carga definitiva con compuertas y `pg_dump`, reversión;
T-50). `migracion` depende de todas las apps y **ninguna depende de ella**. Sus pruebas usan solo libros Excel
sintéticos (`apps/migracion/tests/libros.py`); nunca los Excel reales. Lo que falta del diseño:
`docs/etl/ETL_ARCHITECTURE.md` §10, `ETL_TRANSFORMATION_RULES.md` §10, `DATA_VALIDATION.md` §7.
Impuestos en la migración (D-38, D-39): manda la factura de la DIAN y el formulario 350; tarifas de 2025 y de
retención a proveedores (`RF_SERV_D` 4 %, `RF_SERV_ND` 6 %) en `ParametroTributario`, nunca en el código; control
C-16 (`DeclaracionRetencion`, `etl_declaracion`). Faltan respuestas de la contadora (P-80, P-81, P-82).
**Siguiente**: E10-3 (tesorería) y E10-4, luego el piloto del ETL (etapa 4, base
`zeo_migracion_ensayo`); la etapa 7 después.
**Respuestas del cliente (7-dic-2026)**: D-11..D-30 en `docs/DECISIONS.md`; decisiones de Andrés D-31..D-35.
**Egresos y gastos fijos entran en la primera versión** (D-21, etapa 10, antes de migrar).
Análisis de datos para la migración: `../02_Analisis_datos_cliente/` (fuera del repo).
Al aprobar, cotizaciones avisa a proyectos con `registrar_al_aprobar` (no importa proyectos: T-28). Igual,
proyectos ofrece `registrar_al_cambiar_valor` y `registrar_al_cancelar` y facturación registra sus validaciones (T-46).
El cliente tiene pendientes respuestas P-xx (`docs/DECISIONS.md`). Ver `docs/PROGRESS.md` para el último avance.

Patrones ya establecidos (copiarlos en módulos nuevos): API → `apps/terceros/{serializers,views,urls}.py`
(`AuditoriaMixin`, `SinBorrarMixin`, `PermisosDeModelo`, `FiltroEmpresaMixin` si el modelo tiene empresa);
frontend → `features/clientes/` (types, api con TanStack Query, Page, FichaPage, Form) y `components/`.
Cada app nueva registra sus rutas en `config/urls.py` (`API_V1`) con `SimpleRouter`.

Entorno Windows: en PowerShell 5.1 `Set-Content -Encoding utf8` agrega BOM (rompe `.env` y Python): escribir
archivos con las herramientas de edición o con `[IO.File]::WriteAllText` sin BOM.
