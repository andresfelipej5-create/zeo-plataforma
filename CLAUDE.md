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
                                                  costos, facturacion, recaudos (y luego reportes, migracion)
   models.py · services.py · selectors.py · serializers.py · views.py · urls.py · admin.py · tests/
frontend/src/{api,app,components,features/<modulo>,lib,pages}
docs/            documentación (actualizar siempre)
scripts/         setup.sh/.ps1, check.sh/.ps1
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

Etapa 0 terminada (base técnica). **Siguiente: etapa 1** (`docs/DEVELOPMENT_ROADMAP.md`), una vez Andrés valide el
análisis. Ver `docs/PROGRESS.md` para el último avance.
