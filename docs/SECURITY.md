# Seguridad, roles y protección de información

## 1. Información que maneja la plataforma

| Tipo | Ejemplos | Sensibilidad |
|---|---|---|
| Financiera del negocio | Valores cotizados, facturados, recibidos, márgenes, IVA | Alta (confidencial del negocio) |
| Clientes | Razón social, NIT, contactos | Media |
| **Datos personales de proveedores** | Cédula, fecha de nacimiento, dirección, teléfono, banco, número de cuenta, ARL, EPS, RUT/cédula escaneados (`Proveedores.xlsx`) | **Muy alta** — Ley 1581 de 2012 (habeas data) |
| Credenciales | Contraseñas de usuarios, claves del servidor | Crítica |

## 2. Reglas obligatorias

1. **Ningún secreto en el código ni en Git.** Todo va en `.env` (ignorado). `.env.example` solo tiene marcadores.
2. **Ningún dato real de proveedores** en el repositorio, documentación, datos semilla, pruebas ni capturas.
   Los Excel van en `data/` (ignorado por Git). Para pruebas se usan datos inventados (factory-boy).
3. **Contraseñas** con el hash por defecto de Django (PBKDF2); mínimo 10 caracteres y validadores activos.
4. **Sesión**: cookie `sessionid` HttpOnly, SameSite=Lax, segura en producción; expira a las 10 horas.
   **CSRF** obligatorio en toda petición que modifica datos, incluido el login. Si la sesión vence o el token CSRF
   cambia, la API responde con `codigo` `sin_sesion` o `csrf` (`apps/core/errores.py`): el frontend reintenta
   una vez con un token nuevo o lleva al ingreso y luego regresa a la misma pantalla (T-65).
   **Límite de ingresos** (D-24, T-65): un usuario queda bloqueado 1 hora tras **más de 6 intentos fallidos**
   (venga de donde venga; un ingreso correcto borra el conteo) y un mismo equipo, tras 30 intentos por hora.
   Variables `DJANGO_LIMITE_INGRESO_USUARIO` y `DJANGO_LIMITE_INGRESO_EQUIPO`. El conteo vive en la caché de
   Django: con varios procesos en producción debe ser una caché compartida (base de datos o Redis).
   La documentación de la API (`/api/schema/`, `/api/docs/`) exige sesión.
5. **HTTPS** obligatorio en producción, con HSTS (`config/settings/prod.py`).
6. **Permisos por defecto cerrados**: toda vista de la API exige usuario autenticado; las de negocio usan
   `PermisosDeModelo` (exige también el permiso `view` para leer).
7. **Datos sensibles de proveedores** en tabla aparte (`terceros_proveedordatossensibles`) con su propio permiso.
   Ninguna API los devuelve junto con el proveedor; tendrán endpoint propio con permiso explícito.
8. **Auditoría**: cada registro guarda quién lo creó y modificó. Historial de cambios completo: pendiente de decidir
   (P-27, p. ej. `django-simple-history`).
9. **Borrado**: los datos de negocio no se borran; se anulan o desactivan (`estado=ANULADO`, `activo=False`).
   Las llaves foráneas usan `PROTECT`.
10. **Validación en el backend** de todo dato de entrada; el frontend solo ayuda.
11. **Consultas** solo con el ORM o SQL parametrizado; nunca concatenar texto del usuario en SQL.
12. **Dependencias**: revisar avisos de seguridad (`pip-audit`, `npm audit`) antes de cada despliegue.

## 3. Roles (propuesta — validar con Johan, P-06)

| Permiso | Administrador | Operación | Contabilidad |
|---|---|---|---|
| Ver todo lo operativo (clientes, cotizaciones, proyectos, costos, facturas, recaudos) | Sí | Sí | Sí |
| Crear y editar lo operativo | Sí | Sí | No |
| Borrar / anular | Sí | No | No |
| Ver datos sensibles de proveedores | Sí | **Por decidir** (¿la mamá los necesita para pagar?) | No |
| Administrar usuarios y catálogos tributarios | Sí | No | No |
| Control tributario (`/impuestos`, T-67) | Sí, todas las empresas | **No** | Ver, declarar, pagar, reservar y anular con motivo, solo en las empresas de su `AccesoTributario` |

Persona prevista por rol: Administrador = Johan (y Andrés como soporte técnico); Operación = mamá de Johan;
Contabilidad = contadora, **si** se decide darle acceso. Se configuran con `python manage.py configurar_roles`
(idempotente) y se asignan desde `/admin/`.

**Control tributario (T-67)**: dos llaves. (1) El permiso `tributario.view_perfiltributario` (y los de escritura de
cada acción). (2) Un `AccesoTributario` (usuario + empresa) por cada contribuyente que la persona puede ver; el
Administrador y el superusuario ven todos. Sin acceso a una empresa, la API responde 403 igual si la empresa existe o no; los objetos
pedidos por id (obligación, reserva, pago, compra) se validan contra la empresa. Las consultas son siempre de una sola
empresa: ZËO y JB son contribuyentes distintos y nunca se mezclan. Nada se borra (anulaciones con motivo). Los
accesos se dan desde `/admin/` (quién los recibe: P-91). El Excel se descarga con `Cache-Control: no-store`.

## 4. Pendientes de seguridad

| Código | Tema |
|---|---|
| P-06 | Confirmar usuarios, roles y quién ve datos bancarios de proveedores |
| P-22 | Cifrado en reposo de datos sensibles de proveedores y autorización de tratamiento de datos (habeas data) |
| P-27 | Historial completo de cambios (auditoría) |
| P-28 | Límite de intentos de inicio de sesión: **hecho** con el límite de DRF (D-24, T-65); falta caché compartida al desplegar con varios procesos |
| P-05 | Respaldos: frecuencia, retención y prueba de restauración (depende del hosting) |
| — | Doble factor para Administrador: recomendado para la etapa de despliegue |
