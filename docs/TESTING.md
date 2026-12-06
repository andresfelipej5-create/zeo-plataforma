# Estrategia de pruebas y criterios de aceptación

## 1. Herramientas

| Capa | Herramienta | Dónde | Comando |
|---|---|---|---|
| Backend (unitarias e integración) | pytest + pytest-django + factory-boy | `backend/apps/<modulo>/tests/` | `cd backend && pytest` |
| Calidad Python | ruff (lint + formato) | — | `ruff check . && ruff format --check .` |
| Migraciones al día | Django | — | `python manage.py makemigrations --check --dry-run` |
| Frontend (unitarias y componentes) | Vitest + Testing Library + jsdom | junto al archivo: `*.test.ts(x)` | `cd frontend && npm test` |
| Tipos y lint frontend | TypeScript, oxlint | — | `npm run typecheck && npm run lint` |
| Todo junto | script | `scripts/check.sh` / `check.ps1` | `./scripts/check.sh` |
| Extremo a extremo (flujo completo en navegador) | Playwright **[propuesta, etapa 7]** | `frontend/e2e/` | por definir |

Las pruebas del backend usan **PostgreSQL real** (base `test_<nombre>` que pytest crea y reutiliza con `--reuse-db`;
use `pytest --create-db` después de cambiar migraciones).

## 2. Qué se prueba siempre

1. **Toda regla de dinero** (cálculo de cotización, IVA por empresa, retenciones, saldos, márgenes) con pruebas de
   servicio, incluyendo casos borde: cero, pagos parciales, sobrepago, redondeo, JB sin IVA.
   Caso de referencia obligatorio: la cotización del Excel de ejemplo (subtotal 4.445.000 → RTE FTE 177.800,
   RTE ICA 42.938,70, total antes de IVA 4.665.738,70, IVA 886.490,35, total 5.552.229,05) cuando P-08 confirme la fórmula.
2. **Restricciones de base** (unicidad, no negativos, cuadre) con `pytest.raises(IntegrityError)`.
3. **Permisos**: cada endpoint con usuario anónimo (403), rol sin permiso (403) y rol con permiso (2xx).
4. **Flujo encadenado** (etapa 7): una prueba de integración que recorre cliente → cotización → aprobación →
   proyecto → programación → costo → factura → recaudo → cartera en 0 → rentabilidad correcta.
5. **Frontend**: formatos (pesos, fechas), formularios críticos (validación, errores del servidor), cliente API.

## 3. Convenciones

- Nombre: `test_<qué>_<condición>_<resultado>` en español, p. ej. `test_aplicar_pago_mayor_al_saldo_falla`.
- Datos de prueba **inventados** con factories; jamás nombres, cédulas o cuentas reales de proveedores.
- Fixtures comunes en `backend/conftest.py` (`api_admin`, `api_operacion`, `api_contabilidad`, `crear_usuario`).
- Una prueba que falla no se desactiva ni se marca como "skip" para avanzar: se corrige el código o se consulta.

## 4. Criterios de aceptación generales (Definición de Terminado)

Una tarea está terminada cuando:

1. Cumple sus criterios específicos en `DEVELOPMENT_ROADMAP.md`.
2. `./scripts/check.sh` pasa completo (lint, migraciones, pruebas backend, tipos, lint, pruebas y build frontend).
3. Tiene pruebas nuevas para lo que agrega (reglas de dinero: obligatorio).
4. La documentación afectada está actualizada (`DATABASE.md` si cambió un modelo, `MODULES.md`, `DECISIONS.md`…).
5. Se registró en `docs/PROGRESS.md`.
6. No introduce secretos, datos reales ni configuraciones que aparenten funcionar sin hacerlo.

## 5. Criterios de aceptación de la primera versión (flujo completo)

| # | Criterio | Verificación |
|---|---|---|
| CA-01 | Un usuario de Operación crea un cliente y una cotización con ítems, y el total coincide con el Excel de ejemplo | Prueba de servicio + manual |
| CA-02 | Al aprobar la cotización se crea el proyecto con su desglose por categoría | Prueba de integración |
| CA-03 | El proyecto se programa y aparece en el calendario del mes | Prueba + manual |
| CA-04 | Se registran costos con proveedor y aparecen en cuentas por pagar con vencimiento | Prueba |
| CA-05 | Un pago a proveedor que cubre dos costos deja ambos en saldo 0 | Prueba |
| CA-06 | Se registra la factura (ZËO con IVA; JB sin IVA) con vencimiento calculado | Prueba |
| CA-07 | Un pago recibido con retenciones deja el documento en saldo 0 y lo saca de la cartera | Prueba |
| CA-08 | Un pago parcial deja el saldo correcto y el documento sigue en cartera | Prueba |
| CA-09 | La rentabilidad del proyecto = valor neto − costos | Prueba |
| CA-10 | El tablero muestra por cobrar, por pagar, vencidos e IVA del mes, y cuadra con los listados | Prueba + manual |
| CA-11 | Filtro ZËO/JB funciona en todos los listados y reportes | Prueba |
| CA-12 | La mamá de Johan completa "registrar un pago" sin ayuda (prueba de usabilidad con ella) | Manual, con Johan |
