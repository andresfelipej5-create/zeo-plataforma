#!/usr/bin/env bash
# Verificación completa antes de dar una tarea por terminada:
# lint + migraciones al día + pruebas del backend, y tipos + lint + pruebas + build del frontend.
set -euo pipefail
cd "$(dirname "$0")/.."

echo ">> Backend"
cd backend
. .venv/bin/activate
ruff check .
ruff format --check .
python manage.py makemigrations --check --dry-run
python manage.py check
pytest
cd ..

echo ">> Frontend"
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
echo ">> Todo OK"
