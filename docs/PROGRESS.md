# Bitácora de avances

Registro cronológico (lo más reciente arriba). Una entrada por sesión de trabajo o tarea terminada:
fecha, tarea (código del roadmap), qué se hizo, verificación ejecutada, pendientes o dudas nuevas.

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
