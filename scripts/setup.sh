#!/usr/bin/env bash
# Instalación del entorno de desarrollo (macOS / Linux / Git Bash en Windows).
# Requisitos previos: Python 3.12+, Node.js 22+, PostgreSQL 16 (local o Docker). Ver README.md.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  cp .env.example .env
  echo ">> Se creó .env a partir de .env.example."
  echo ">> Edítelo (DJANGO_SECRET_KEY, POSTGRES_PASSWORD y DATABASE_URL) y vuelva a ejecutar este script."
  exit 1
fi

echo ">> Backend: entorno virtual y dependencias"
cd backend
python3 -m venv .venv
. .venv/bin/activate
pip install --upgrade pip >/dev/null
pip install -r requirements/dev.txt

echo ">> Base de datos: migraciones y roles"
python manage.py migrate
python manage.py configurar_roles
cd ..

echo ">> Frontend: dependencias"
cd frontend
npm install
cd ..

echo ""
echo "Listo. Siguientes pasos:"
echo "  1) Crear su usuario administrador:  cd backend && . .venv/bin/activate && python manage.py createsuperuser"
echo "  2) Backend:   cd backend && . .venv/bin/activate && python manage.py runserver"
echo "  3) Frontend:  cd frontend && npm run dev   ->  http://localhost:5173"
