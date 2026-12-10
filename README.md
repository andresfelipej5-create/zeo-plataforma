# Plataforma ZËO

Plataforma web para el control de cotizaciones, proyectos, costos, facturación, cartera y rentabilidad de
**ZËO SAS** (fotografía publicitaria) y de los trabajos de Johan como persona natural (**JB**).
Reemplaza los Excel de "control general".

- Contexto del negocio: [`docs/BUSINESS_CONTEXT.md`](docs/BUSINESS_CONTEXT.md)
- Guía para Claude Code: [`CLAUDE.md`](CLAUDE.md)
- Plan: [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) · Avances: [`docs/PROGRESS.md`](docs/PROGRESS.md)
- Preguntas abiertas: [`docs/DECISIONS.md`](docs/DECISIONS.md)

**Estado**: etapa 1 construida (clientes, contactos, proveedores, filtro ZËO/JB, componentes base), pendiente de
verificación completa. Los demás módulos se construyen por etapas (ver el plan).

## Tecnologías

Django 5.2 LTS + Django REST Framework · PostgreSQL 16 · React 19 + TypeScript + Vite · Tailwind CSS 4 ·
pytest · Vitest. Justificación en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Requisitos previos

| Herramienta | Versión | Para qué |
|---|---|---|
| Python | 3.12 o superior | Backend |
| Node.js | 22 o superior (con npm) | Frontend |
| PostgreSQL | 16 | Base de datos. Opción A: Docker Desktop + `docker-compose.yml`. Opción B: instalarlo |
| Git | cualquiera reciente | Control de versiones |
| Visual Studio Code | — | Editor; al abrir el proyecto ofrece las extensiones recomendadas |
| Claude Code | — | Extensión de VS Code o CLI |

## Instalación

1. **Configurar variables de entorno**
   ```bash
   cp .env.example .env          # Windows: copy .env.example .env
   ```
   Edite `.env`:
   - `DJANGO_SECRET_KEY`: genere una con `python -c "import secrets; print(secrets.token_urlsafe(50))"`.
   - `POSTGRES_PASSWORD`: una clave local cualquiera.
   - `DATABASE_URL`: `postgres://zeo:<la misma clave>@localhost:5432/zeo_dev`.

2. **Levantar PostgreSQL**
   - Opción A (Docker): `docker compose up -d` (usa los valores `POSTGRES_*` de `.env`).
   - Opción B en Windows (PostgreSQL instalado, 16 o superior): ejecute una vez
     `powershell -ExecutionPolicy Bypass -File scripts\crear_base_local.ps1`. Lee usuario, clave y base del `.env`
     y solo le pide la clave del superusuario `postgres`.
   - Opción B manual (cualquier sistema): cree el usuario y la base:
     ```sql
     CREATE USER zeo WITH PASSWORD '<clave>' CREATEDB;
     CREATE DATABASE zeo_dev OWNER zeo;
     ```
     `CREATEDB` es necesario para que las pruebas creen su propia base.

3. **Instalar dependencias, migrar y crear roles**
   ```bash
   ./scripts/setup.sh            # Windows (PowerShell): scripts\setup.ps1
   ```

4. **Crear su usuario administrador**
   ```bash
   cd backend
   source .venv/bin/activate     # Windows: .venv\Scripts\Activate.ps1
   python manage.py createsuperuser
   ```

## Ejecutar

Dos terminales:

```bash
# Terminal 1 — backend (http://localhost:8000)
cd backend && source .venv/bin/activate && python manage.py runserver

# Terminal 2 — frontend (http://localhost:5173)
cd frontend && npm run dev
```

Abra **http://localhost:5173** e inicie sesión. Otras direcciones útiles:
`http://localhost:8000/admin/` (administración de Django) y `http://localhost:8000/api/docs/` (documentación de la API).

## Probar

```bash
./scripts/check.sh               # todo: lint, migraciones, pruebas backend y frontend, build
cd backend && pytest             # solo backend (pytest --create-db tras cambiar migraciones)
cd frontend && npm test          # solo frontend
```

## Migración de los Excel (ETL)

Comandos `python manage.py etl_*` desde `backend/`; guía completa en `docs/etl/ETL_EXECUTION_GUIDE.md`. Por defecto
todo corre en **ensayo** (no deja nada en la base). Variables opcionales en `.env`: `ETL_DATA_DIR` (copias, reportes
y respaldos; por defecto `data/`) y `ETL_PG_DUMP` (ruta de `pg_dump` para el respaldo antes de una carga definitiva).

## Trabajar con Claude Code

1. Abra la carpeta `zeo-plataforma` en VS Code.
2. Inicie Claude Code. Pídale: *"Lee CLAUDE.md y la documentación de docs/ y continúa con la siguiente tarea del roadmap."*
3. Claude registra cada avance en `docs/PROGRESS.md` y las dudas nuevas en `docs/DECISIONS.md`.

## Dependencias

- Backend: `backend/requirements/base.txt` (producción), `dev.txt` (pruebas y lint), `lock.txt` (versiones exactas probadas).
- Frontend: `frontend/package.json` y `package-lock.json`. Iconos: `lucide-react` (T-54), solo a través de
  `src/components/Icono.tsx`.

## Qué NO está configurado todavía

- **Producción definitiva**: hosting, dominio, base en la nube, correo y respaldos están por decidir (`docs/DECISIONS.md` P-05).
  Mientras tanto hay un **sitio de demostración** en Render que se publica solo con cada push a `main`:
  ver [`docs/DEPLOY.md`](docs/DEPLOY.md).
- **Migración de los Excel**: etapa 8, depende de respuestas pendientes.
- Ver la lista completa en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §8.

## Datos reales

Los Excel de ZËO/JB y el de proveedores **no van al repositorio**. Guárdelos en `data/` (ignorado por Git).
`Proveedores.xlsx` contiene datos personales y bancarios: ver [`docs/SECURITY.md`](docs/SECURITY.md).
