# Decisiones

Registro de decisiones **tomadas** (con su origen) y **pendientes** (que nadie debe asumir).
Cuando una pendiente se resuelva: moverla a "Tomadas", con fecha, quién decidió y el cambio en código/documentos.

Formato de origen: **R** = reunión Johan–Andrés 3-dic-2026 (minuto), **A** = encargo de Andrés, **X** = Excel,
**T** = propuesta técnica de Claude (vigente hasta que Andrés diga lo contrario).

## Tomadas

| Código | Decisión | Origen | Fecha |
|---|---|---|---|
| D-01 | Stack: Python/Django + DRF, React + TypeScript, PostgreSQL, Tailwind, Git | A | 2026-12-06 |
| D-02 | Un solo registro para ZËO y JB, con filtro por empresa | R 55:08 | 2026-12-03 |
| D-03 | Inventario de equipos queda para después; primero lo financiero | R 40:37 | 2026-12-03 |
| D-04 | Días de crédito de proveedores se ingresan a mano por ahora | R 53:04 | 2026-12-03 |
| D-05 | La web va en la nube con dominio propio, no en hosting gratuito | R 45:32 | 2026-12-03 |
| D-06 | Lo pagado sale de la vista de cartera pero se conserva en el historial | R 23:04–23:17 | 2026-12-03 |
| D-07 | Equipo propio no genera costo en el proyecto (rentabilidad bruta) | R 14:04 | 2026-12-03 |
| D-08 | La factura electrónica se sigue emitiendo en la DIAN; la plataforma solo la registra | R 24:42 (inferido: no se pidió emitir) | 2026-12-06 |
| D-09 | Desarrollo por iteraciones semanales revisadas con Johan | R 47:26 | 2026-12-03 |
| T-01 | Django 5.2 LTS (no 6.x) | T | 2026-12-06 |
| T-02 | Autenticación por sesión de Django (cookie HttpOnly + CSRF), no JWT | T | 2026-12-06 |
| T-03 | Monorepo con backend, frontend y docs | T | 2026-12-06 |
| T-04 | Roles como Grupos de Django: Administrador, Operación, Contabilidad | T | 2026-12-06 |
| T-05 | Saldos (cartera, por pagar) calculados, no almacenados | T | 2026-12-06 |
| T-06 | Pagos con tablas de aplicación N:M (un pago cubre varios documentos/costos) | T, X ("ZEO89,90,91,92") | 2026-12-06 |
| T-07 | Categorías de concepto como catálogo (filas), no columnas | T, R 3:44 | 2026-12-06 |
| T-08 | Un costo de proyecto = un proveedor + una categoría (el desglose del Excel se parte en filas) | T | 2026-12-06 |
| T-09 | Pruebas sobre PostgreSQL real, no SQLite | T | 2026-12-06 |
| T-10 | Código de dominio en español (modelos, campos, rutas de API); términos técnicos del framework en inglés | T | 2026-12-06 |
| T-11 | Un proyecto puede tener varios documentos de cobro; un documento pertenece a un solo proyecto | T, X | 2026-12-06 |
| T-12 | Rentabilidad por proyecto = valor neto − costos de proveedores (sin gastos fijos) | T | 2026-12-06 |
| T-13 | Sitio de **demostración** en Render (plan gratuito, sin datos reales) para que Johan vea el avance; no reemplaza D-05/P-05 (hosting definitivo con dominio propio) | Andrés | 2026-12-09 |

## Pendientes (no asumir: preguntar a Andrés)

### Datos del Excel (bloquean la migración, etapa 8)
| Código | Pregunta | Contexto |
|---|---|---|
| P-01 | ¿Qué significa la **"P"** delante de las fechas de pago en la hoja PROV (p. ej. `P06/03/26`)? ¿Pagado, programado, parcial? | El importador v1 la guarda aparte (`marca_p`) |
| P-02 | Hay ~40 trabajos **sin factura** por ~48 M (p. ej. GIO, DANILO). ¿Son cartera por cobrar, trabajos internos o no facturables? | Cambia el saldo de cartera de forma importante |
| P-03 | 4 trabajos aparecen **en ZËO y en JB** a la vez (UTOPICO jun, RIO ago ×2, LISA PALOMINO ago). ¿A cuál pertenecen? | Riesgo de duplicar ingresos |
| P-04 | **RAPPI**: ¿es RappiPay (cuenta bancaria) o otro producto? (BC = Bancolombia ya lo dijo Johan, 7:25) | Nombre de la cuenta |
| P-26 | 13 trabajos cuyo desglose no suma el valor neto; 21 sin valor; 9 cuentas de cobro con IVA. ¿Se corrigen en el Excel o se importan tal cual con alerta? | `tools/importador_v1/`, reporte de importación |

### Reglas de negocio (bloquean etapas 2–7)
| Código | Pregunta | Afecta |
|---|---|---|
| P-07 | **Retenciones**: ¿base mínima para RTE FTE 4 % y RTE ICA 0,966 %? ¿Siempre se aplican? ¿Las practican también a JB? (confirmar con la contadora) | Cotización, recaudo |
| P-08 | **"Sumar retenciones"**: la cotización suma 4 % + 0,966 % sobre el subtotal (`TOTAL = SUBTOTAL × 1,04966`), pero en el Excel de ZËO el valor neto suele ser desglose ÷ 0,95. ¿Cuál es la fórmula correcta? | Cotización (etapa 2) |
| P-09 | **Consecutivo de cotización**: el ejemplo es `021126-0001`. ¿Qué significa cada parte y cómo se numera? | Cotización |
| P-10 | **Plazo de pago por defecto** para vencimientos: la cotización dice 30 días; en la reunión, "60–90 días". ¿Cuál usar si el cliente no tiene plazo? | Facturación, cartera |
| P-11 | **Día de viaje al 50 %**: ¿total del ítem = cantidad × tarifa × (días + 0,5 × días de viaje)? | Cotización |
| P-12 | ¿Una factura puede cubrir **varios proyectos**? (no se vio en los datos) | Modelo de facturación |
| P-13 | Si la cotización cambia **después de aprobada** (más asistentes, más equipo): ¿se edita, se crea versión nueva, o se ajusta solo el proyecto? | Cotización, proyecto |
| P-17 | **IVA recibido** con pagos parciales: ¿proporcional al valor pagado? | Reporte de IVA |
| P-19 | Umbral de "por vencer" para alertas (¿7 días?) | Cartera, por pagar |
| P-20 | Estados del proyecto y quién lo marca como realizado | Proyectos |
| P-24 | ¿JB **nunca** cobra IVA? ¿Siempre emite cuenta de cobro y ZËO siempre factura? | Facturación |

### Producto, usuarios e infraestructura
| Código | Pregunta | Afecta |
|---|---|---|
| P-05 | **Hosting**, base de datos en la nube, dominio (GoDaddy u otro) y presupuesto mensual | Despliegue |
| P-06 | **Usuarios y roles**: ¿quiénes entran? ¿La contadora tendrá acceso? ¿La mamá ve datos bancarios de proveedores? | Seguridad |
| P-14 | **Google Calendar**: ¿reemplazarlo por el calendario de la plataforma o sincronizar? | Programación |
| P-15 | **Correo** para enviar cotizaciones: ¿desde qué cuenta/servicio? | Cotización PDF |
| P-16 | **Logo**, colores y datos fijos (dirección, teléfono, condiciones) para PDF y pantallas | UX, PDF |
| P-21 | ¿Egresos generales y gastos fijos entran en la primera versión o después? (hoy: después) | Alcance |
| P-22 | Datos sensibles de proveedores: ¿se importan a la plataforma? ¿Con autorización de tratamiento de datos? ¿Cifrados? | Seguridad, migración |
| P-25 | ¿Qué reportes necesita la contadora y en qué formato (Excel)? | Reportes |
| P-27 | ¿Se requiere historial completo de cambios (quién cambió qué valor)? | Auditoría |
| P-28 | Política de contraseñas y bloqueo por intentos fallidos | Seguridad |
| P-29 | Año de corte de la migración: ¿solo 2026 o también años anteriores? | Migración |
| P-30 | Documento de identidad de JB (para encabezados de cuentas de cobro) | Datos iniciales |

## Información que Andrés todavía debe proporcionar

1. Respuestas a P-01, P-02, P-03, P-04, P-26 (para migrar datos).
2. Respuestas a P-07, P-08, P-09, P-10, P-11, P-13 (para cerrar cotizaciones y facturación).
3. Logo y datos de marca de ZËO (P-16).
4. Lista de usuarios iniciales con su rol (P-06).
5. Decisión de hosting y dominio, y credenciales cuando se despliegue (P-05) — **nunca** en el repositorio.
6. Ejemplos de consolidado de cartera que se envía a clientes y de reportes para la contadora (P-25).
