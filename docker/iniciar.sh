#!/usr/bin/env sh
# Arranque del sitio publicado (Render). Cada paso es idempotente.
set -e
cd /app/backend
python manage.py migrate --noinput
python manage.py configurar_roles
python manage.py crear_usuarios_demo
exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers "${WEB_CONCURRENCY:-2}" --timeout 60
