# Imagen del sitio publicado (Render). Para desarrollo local NO se usa: ver README.
# Etapa 1: compilar la app React.
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Etapa 2: Django + gunicorn, que también entrega la app compilada.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DJANGO_SETTINGS_MODULE=config.settings.prod \
    FRONTEND_DIST_DIR=/app/frontend/dist
WORKDIR /app
COPY backend/requirements/ backend/requirements/
RUN pip install --no-cache-dir -r backend/requirements/prod.txt
COPY backend/ backend/
COPY docker/iniciar.sh docker/iniciar.sh
COPY --from=frontend /app/frontend/dist frontend/dist
# collectstatic no toca la base ni usa secretos reales: valores de relleno solo para este paso.
RUN cd backend && DJANGO_SECRET_KEY=solo-para-compilar DATABASE_URL=postgres://x:x@localhost:5432/x \
    python manage.py collectstatic --noinput
RUN useradd --create-home zeo && chown -R zeo /app
USER zeo
EXPOSE 8000
CMD ["sh", "docker/iniciar.sh"]
