# Arquitectura

## 1. Justificación de las decisiones tecnológicas

Andrés fijó el stack en el encargo del proyecto (Django + DRF, React + TypeScript, PostgreSQL, Tailwind).
Aquí se justifica por qué encaja con este negocio y se explican las decisiones de detalle que sí tomé yo
(marcadas **[propuesta]**, validables en `DECISIONS.md`).

| Decisión | Por qué encaja | Alternativa descartada |
|---|---|---|
| **Python + Django 5.2 LTS** | Admin incluido (útil desde el día 1 para revisar datos), ORM con migraciones, autenticación y permisos por grupo listos, `Decimal` nativo para dinero. 5.2 es LTS: parches de seguridad hasta abril 2028, menos actualizaciones forzadas para un equipo de una persona. **[propuesta: versión]** | Django 6.x (más nuevo, soporte más corto) |
| **Django REST Framework** | Serializadores con validación, permisos por modelo, filtros (`django-filter`) y documentación OpenAPI (`drf-spectacular`) | Django Ninja (menos ecosistema de permisos) |
| **PostgreSQL 16** | Integridad real (CHECK, índices únicos parciales, funciones), `NUMERIC` exacto, transacciones con bloqueo de filas para pagos concurrentes; disponible gestionado en cualquier nube | SQLite (no apto para nube multiusuario), MySQL (CHECK y parciales más limitados) |
| **React 19 + TypeScript** | Tipos que evitan errores en formularios de dinero; ecosistema grande; Claude Code lo maneja bien | Plantillas de Django (menos interactivo para cotizaciones con ítems dinámicos) |
| **Vite** | Plantilla oficial `react-ts`, servidor de desarrollo con proxy a Django | Create React App (abandonado) |
| **Tailwind CSS 4** | Tokens de diseño en un solo archivo (`src/index.css`), consistencia sin hojas de estilo sueltas | CSS a mano |
| **React Router** + **TanStack Query** | Rutas por módulo; caché y recarga de datos de la API sin estado global manual **[propuesta]** | Redux (más código para este tamaño) |
| **Sesión de Django con cookie HttpOnly + CSRF** | Mismo dominio para web y API; la cookie no es legible por JavaScript (mitiga robo de token por XSS); cierre de sesión real en servidor; nada extra que instalar **[propuesta]** | JWT en localStorage (expuesto a XSS, revocación compleja) |
| **Roles con Grupos de Django** | Permisos ver/crear/editar/borrar por modelo ya existen; se administran desde el admin **[propuesta]** | Tabla de roles propia |
| **Monorepo** (`backend/` + `frontend/` + `docs/`) | Un solo lugar para Claude Code y para la documentación; cambios de API y pantalla en el mismo commit | Dos repositorios |
| **pytest + pytest-django**, **Vitest + Testing Library** | Estándar de cada ecosistema; Vitest comparte configuración con Vite | unittest, Jest |
| **Ruff** (Python) y **oxlint** (TS, viene en la plantilla de Vite) | Rápidos, una sola herramienta cada uno | flake8+isort+black, ESLint |
| **Docker solo para PostgreSQL local** | Evita instalar PostgreSQL a mano; opcional | Contenerizar todo (más complejo para empezar) |

**Hosting de producción: sin decidir** (P-05). La arquitectura no depende del proveedor: cualquier servicio que
ejecute Python/WSGI, sirva archivos estáticos y ofrezca PostgreSQL gestionado con respaldos sirve.

## 2. Vista general

```mermaid
flowchart LR
  U[Navegador] -->|HTTPS, mismo dominio| W[Servidor web / proxy]
  W -->|/ estáticos| FE[Build de React]
  W -->|/api, /admin| BE[Django + DRF]
  BE --> DB[(PostgreSQL)]
  BE --> FS[(Archivos: RUT, PDF)]
```

- **Desarrollo**: el navegador habla con Vite (`localhost:5173`); Vite reenvía `/api`, `/admin` y `/static` a Django
  (`localhost:8000`). Mismo origen → cookies y CSRF funcionan igual que en producción.
- **Producción (propuesta)**: el build de React (`frontend/dist`) y Django bajo el mismo dominio. Detalle al decidir P-05.

## 3. Estructura de carpetas

```text
zeo-plataforma/
├── CLAUDE.md                 Guía principal para Claude Code (leer primero)
├── README.md                 Instalación y comandos
├── .env.example              Variables de entorno (sin secretos reales)
├── docker-compose.yml        PostgreSQL local (opcional)
├── docs/                     Documentación funcional y técnica (este archivo y 12 más)
├── scripts/                  setup.sh/.ps1 (instalación), check.sh/.ps1 (verificación completa)
├── tools/                    generar_diccionario.py; importador_v1/ (referencia, no se ejecuta en la app)
├── data/                     Excel y respaldos locales (ignorado por Git)
├── .vscode/                  Configuración y extensiones recomendadas
├── .claude/settings.json     Permisos de Claude Code para el proyecto
├── backend/
│   ├── manage.py
│   ├── pyproject.toml        Configuración de pytest y ruff
│   ├── conftest.py           Fixtures de pruebas (usuarios por rol, cliente API)
│   ├── requirements/         base.txt, dev.txt, lock.txt (versiones exactas probadas)
│   ├── config/
│   │   ├── settings/         base.py, dev.py, test.py, prod.py
│   │   └── urls.py           /admin, /api/v1/, /api/schema/, /api/docs/
│   └── apps/
│       └── <modulo>/
│           ├── models.py     Tablas
│           ├── services.py   Reglas de negocio y cálculos (a crear por etapa)
│           ├── selectors.py  Consultas de lectura complejas (cartera, reportes) (a crear)
│           ├── serializers.py
│           ├── views.py      ViewSets delgados: validan, llaman services/selectors, responden
│           ├── urls.py
│           ├── admin.py
│           ├── migrations/
│           └── tests/
└── frontend/
    ├── vite.config.ts        Proxy a Django, Tailwind, Vitest
    └── src/
        ├── main.tsx          Proveedores (React Query, Auth, Router)
        ├── index.css         Tokens de diseño (Tailwind @theme)
        ├── api/client.ts     Único cliente HTTP (cookie + CSRF)
        ├── app/              router, layout, menú de módulos
        ├── components/       Componentes reutilizables (botones, tablas, campos de dinero)
        ├── features/<modulo>/ Pantallas, hooks y tipos de cada módulo
        ├── lib/              Utilidades (formato de pesos y fechas)
        ├── pages/            Páginas genéricas
        └── test/             Configuración de pruebas
```

## 4. Capas del backend

1. **Modelos**: estructura y restricciones de una tabla. Sin lógica que cruce tablas.
2. **Servicios** (`services.py`): toda regla de negocio que crea o modifica datos (calcular totales, aprobar cotización,
   aplicar un pago). Transaccionales (`transaction.atomic`) y probados directamente.
3. **Selectores** (`selectors.py`): consultas de lectura con agregaciones (cartera, por pagar, rentabilidad, IVA).
4. **API** (serializers + views): entrada/salida y permisos. No contienen reglas de negocio.

## 5. API

- Prefijo `/api/v1/`. Recursos en plural y en español: `/clientes/`, `/cotizaciones/`, `/proyectos/`…
- Acciones de negocio como endpoints explícitos: `POST /cotizaciones/{id}/aprobar/`, `POST /recaudos/` (con aplicaciones).
- Montos como texto decimal (`"1234567.00"`) para no perder precisión; fechas `AAAA-MM-DD`.
- Filtro de empresa común: `?empresa=ZEO|JB` (sin parámetro = ambas).
- Paginación de 50; búsqueda `?search=`; orden `?ordering=`.
- Documentación automática en `/api/docs/` (solo usuarios autenticados en producción: pendiente de configurar en etapa 11).
- Errores en formato DRF: `{"campo": ["mensaje"]}` o `{"detail": "mensaje"}`, en español.

## 6. Frontend

- Una carpeta por módulo en `features/`. Cada una con: `api.ts` (llamadas con TanStack Query), `types.ts`,
  páginas y componentes propios.
- Estado del servidor solo con TanStack Query; estado local con `useState`. Sin estado global adicional salvo la
  sesión (`AuthContext`) y el filtro de empresa (a crear en la etapa 1).
- Nunca se calculan totales de dinero definitivos en el frontend; puede mostrar una vista previa, pero el valor que
  vale es el que devuelve la API.

## 7. Entornos y configuración

| Entorno | Settings | Base de datos | Notas |
|---|---|---|---|
| Desarrollo | `config.settings.dev` | PostgreSQL local (Docker o instalado) | DEBUG activo |
| Pruebas | `config.settings.test` | PostgreSQL local, base `test_<nombre>` creada por pytest | Hash de contraseñas rápido |
| Producción | `config.settings.prod` | PostgreSQL gestionado (**por definir**) | HTTPS, cookies seguras, HSTS. **No está desplegado** |

Toda configuración variable va en `.env` (ver `.env.example`). No hay credenciales en el código.

## 8. Lo que NO está configurado todavía (requiere decisiones o servicios externos)

| Elemento | Qué falta |
|---|---|
| Hosting y dominio | Elegir proveedor y comprar dominio (P-05). `prod.py` está listo pero sin probar en un servidor real |
| Archivos estáticos en producción | Depende del hosting (WhiteNoise o CDN) |
| Almacenamiento de archivos (RUT, PDF) | Local en desarrollo; en producción depende del hosting |
| Correo saliente (enviar cotizaciones) | Proveedor SMTP y credenciales (P-15) |
| Respaldos automáticos | Depende del proveedor de base de datos |
| Monitoreo de errores | Por decidir (p. ej. Sentry) |
| Google Calendar | Credenciales de Google y decisión P-14 |
