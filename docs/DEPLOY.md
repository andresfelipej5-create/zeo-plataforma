# Sitio de demostración en internet (Render)

Objetivo: que Johan entre por internet, con usuario y clave, y vea cómo va quedando la plataforma.
**No es la producción definitiva**: el hosting final con dominio propio sigue pendiente (D-05, P-05 en
`DECISIONS.md`). Aquí **no se cargan datos reales** de los Excel.

## Cómo funciona

- `render.yaml` (Blueprint) crea en Render un servicio web gratuito y una base PostgreSQL 16 gratuita.
- `Dockerfile` compila la app React y la sirve desde Django (WhiteNoise + gunicorn), en el mismo dominio
  que la API, así la sesión y el CSRF funcionan igual que en desarrollo.
- `docker/iniciar.sh` en cada arranque: `migrate`, `configurar_roles` y `crear_usuarios_demo`.
- Cada push a `main` vuelve a publicar el sitio solo (`autoDeploy: true`).

## Límites del plan gratuito (verificados 2026-12-09)

- El servicio se duerme tras ~15 min sin visitas; la primera visita después tarda alrededor de 1 minuto.
- La base gratuita **vence a los 30 días** de creada. Como es una demo sin datos reales, basta con crear una
  nueva desde el panel de Render (o pasar a un plan pago). Fuente: https://render.com/docs/free

## Montarlo por primera vez (una sola vez, en el navegador)

1. Entrar a https://dashboard.render.com y registrarse con la cuenta de GitHub.
2. **New → Blueprint**, autorizar el repositorio `zeo-plataforma` y elegir la rama `main`.
3. Render pide cuatro valores (no se guardan en el repositorio):
   - `ZEO_ADMIN_USUARIO` / `ZEO_ADMIN_CLAVE`: usuario de Andrés (entra también a `/admin`).
   - `ZEO_DEMO_USUARIO` / `ZEO_DEMO_CLAVE`: usuario para Johan.
4. **Apply**. La primera publicación tarda unos minutos. La URL queda como `https://zeo-plataforma.onrender.com`
   (o parecida si el nombre está tomado).

Para cambiar una clave: Render → servicio → *Environment* → editar la variable → se reinicia solo y
`crear_usuarios_demo` la actualiza.

## Variables de entorno del sitio

| Variable | Origen |
|---|---|
| `DATABASE_URL` | La pone Render desde la base `zeo-db` |
| `DJANGO_SECRET_KEY` | La genera Render |
| `DJANGO_SETTINGS_MODULE` | `config.settings.prod` (fijada en el `Dockerfile`) |
| `RENDER_EXTERNAL_HOSTNAME` | La pone Render; `prod.py` la agrega a `ALLOWED_HOSTS` y `CSRF_TRUSTED_ORIGINS` |
| `ZEO_ADMIN_*`, `ZEO_DEMO_*` | Se escriben a mano en Render |

## Probarlo localmente como en el servidor

```bash
cd frontend && npm run build && cd ../backend
DJANGO_SETTINGS_MODULE=config.settings.prod DJANGO_SECURE_SSL_REDIRECT=False DJANGO_ALLOWED_HOSTS=localhost \
  python manage.py collectstatic --noinput
DJANGO_SETTINGS_MODULE=config.settings.prod DJANGO_SECURE_SSL_REDIRECT=False DJANGO_ALLOWED_HOSTS=localhost \
  gunicorn config.wsgi:application --bind 127.0.0.1:8000
```
