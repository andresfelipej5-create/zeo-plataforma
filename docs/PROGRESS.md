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
