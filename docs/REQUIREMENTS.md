# Requerimientos

> Cada requerimiento indica su **origen**: R = reunión 3-dic-2026, X = Excel, A = encargo de Andrés (prompt del proyecto),
> P = propuesta técnica (validar). Prioridad: **M** = primera versión (flujo completo), **D** = después.
> Estado inicial de todos: *pendiente*. Los requisitos con dudas abiertas enlazan a `DECISIONS.md`.

## Requerimientos funcionales

### Generales
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-01 | Iniciar y cerrar sesión con usuario y contraseña | A | M |
| RF-02 | Filtro global por empresa: ZËO, JB o ambas | R 55:08 | M |
| RF-03 | Buscar por cliente, referencia, mes y combinaciones ("río representa septiembre") | R 21:48 | M |
| RF-04 | Todo cálculo de dinero lo hace el sistema; el usuario no digita totales | R 43:50, A | M |
| RF-05 | Al registrar un pago (recibido o hecho) se actualiza todo lo relacionado sin otra acción | R 22:58 | M |

### Clientes y proveedores
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-10 | Crear, editar, buscar y desactivar clientes (nombre, NIT/CC, DV, plazo de pago, contacto) | R 51:05, X | M |
| RF-11 | Contactos por cliente | X cotización | M |
| RF-12 | Crear, editar, buscar proveedores, con días de crédito manuales y conceptos que presta | R 53:04 | M |
| RF-13 | Datos personales y bancarios de proveedores, visibles solo para roles autorizados | X Proveedores.xlsx | D (P-06, P-22) |

### Cotizaciones
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-20 | Crear cotización con encabezado (cliente, contacto, referencia, trabajo, territorio, tiempo, medios) | X | M |
| RF-21 | Ítems con categoría, cantidad, días, días de viaje (50 %), tarifa; total por ítem | X | M |
| RF-22 | Cálculo de subtotal, retenciones opcionales ("sumar retenciones"), IVA según empresa y total | X, R 12:16 | M (fórmula P-08) |
| RF-23 | Por ítem: fuente (propio/proveedor), proveedor y costo estimado; margen esperado | X hoja INVENTARIO, R 13:19 | M |
| RF-24 | Estados: borrador, enviada, aprobada, rechazada, anulada | P | M |
| RF-25 | Duplicar una cotización existente como base | P | D |
| RF-26 | PDF con logo y condiciones; envío por correo | R 46:52 | D (P-15, P-16) |
| RF-27 | Consecutivo automático por empresa | X | M (formato P-09) |

### Proyectos y programación
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-30 | Al aprobar una cotización se crea el proyecto con su desglose por categoría | R 14:43 | M |
| RF-31 | Crear proyecto sin cotización (casos especiales e históricos) | X | M |
| RF-32 | Programar uno o varios días por proyecto | R 49:13 | M |
| RF-33 | Calendario mensual de proyectos | R 50:21 | M |
| RF-34 | Integración con Google Calendar | R 50:31 | D (P-14) |
| RF-35 | Estados de proyecto: programado, realizado, cancelado | P | M (P-20) |

### Costos y cuentas por pagar
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-40 | Registrar costos del proyecto por proveedor y categoría | X PROV, R 36:17 | M |
| RF-41 | Sugerir costos desde los ítems de la cotización con proveedor | P | M |
| RF-42 | Cuentas por pagar por proveedor con vencimiento (fecha + días de crédito) y alertas | R 21:02, 53:24 | M |
| RF-43 | Registrar un pago a proveedor que cubra uno o varios costos | R 37:05 | M |
| RF-44 | Consolidado por proveedor y periodo | R 37:47 | M |

### Facturación
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-50 | Registrar factura (ZËO) o cuenta de cobro (JB) de un proyecto | X | M |
| RF-51 | IVA 19 % solo para empresa responsable de IVA | X | M |
| RF-52 | Un proyecto puede tener varios documentos de cobro | X ("ZEO89,90,91,92") | M |
| RF-53 | Fecha de vencimiento = emisión + plazo del cliente | R 19:19 | M (P-10) |
| RF-54 | Guardar CUFE (opcional) | R 30:37 | D |

### Recaudo y cartera
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-60 | Registrar pago recibido (fecha, valor, cuenta) y aplicarlo a uno o varios documentos | R 22:36 | M |
| RF-61 | Sugerir retenciones (RTE FTE, RTE ICA) para que el pago cuadre con el documento | R 5:03 | M |
| RF-62 | Cartera por cliente: documentos con saldo, días de vencimiento, edades | R 19:34 | M |
| RF-63 | Alertas: documentos por vencer y vencidos | R 20:20 | M |
| RF-64 | Los documentos pagados salen de la cartera y quedan en el historial | R 23:04 | M |
| RF-65 | Consolidado de cartera de un cliente para enviarle | R 18:10 | D |

### Rentabilidad, IVA y tablero
| ID | Requerimiento | Origen | Prioridad |
|---|---|---|---|
| RF-70 | Rentabilidad por proyecto: ingreso neto − costos, margen y % | A, R 12:52 | M |
| RF-71 | Rentabilidad agregada por cliente, mes y empresa | A | M |
| RF-72 | Control de IVA por mes de emisión: facturado, recibido, por recibir | R 32:46 | M (P-17) |
| RF-73 | Tablero de 10 segundos: por cobrar, por pagar, vencidos, IVA a reservar, ingresos del mes, margen | R 47:48 | M |

### Posteriores (registrados, no en la primera versión)
| ID | Requerimiento | Origen |
|---|---|---|
| RF-80 | Egresos generales y gastos fijos mensuales | X EGRESOS MES, GASTOS FIJOS MES |
| RF-81 | Inventario de equipos (y checklist por cotización) | R 40:15, X INVENTARIO |
| RF-82 | Cruce con DIAN (CUFE) de facturas emitidas y recibidas | R 31:21 |
| RF-83 | Reportes para la contadora (ingresos/egresos del mes) | X |
| RF-84 | Importar los Excel 2026 | A (ver DATA_MIGRATION.md) |

## Requerimientos no funcionales

| ID | Requerimiento |
|---|---|
| RNF-01 | **Usabilidad**: una persona no técnica (mamá de Johan) debe poder registrar un pago en menos de 1 minuto y sin manual. Textos en español de Colombia. |
| RNF-02 | **Exactitud**: montos con `Decimal` (nunca `float`) en backend; redondeo a peso al mostrar. Totales calculados en el backend. |
| RNF-03 | **Integridad**: reglas críticas también como restricciones en PostgreSQL (unicidad, no negativos, totales que cuadran). |
| RNF-04 | **Seguridad**: HTTPS en producción, sesiones con cookie HttpOnly + CSRF, contraseñas con hash, roles y permisos por módulo, datos sensibles separados. Ver SECURITY.md. |
| RNF-05 | **Trazabilidad**: cada registro guarda quién y cuándo lo creó/modificó. |
| RNF-06 | **Disponibilidad**: alojamiento en la nube pagado (no gratuito), con respaldos automáticos diarios de la base. Proveedor por definir (P-05). |
| RNF-07 | **Rendimiento**: listas y tablero en < 2 s con 5 años de datos (~1.000 proyectos/año). |
| RNF-08 | **Mantenibilidad**: pruebas automatizadas para toda regla de dinero; documentación actualizada en cada cambio. |
| RNF-09 | **Escalabilidad funcional**: nuevos módulos (inventario, egresos, DIAN) sin rehacer el modelo. |
| RNF-10 | **Responsive**: usable en computador y tablet; consulta en celular. |
| RNF-11 | **Privacidad**: datos personales de proveedores tratados conforme a la Ley 1581 de 2012 (habeas data). |
