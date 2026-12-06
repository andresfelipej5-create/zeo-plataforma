# Módulos de la plataforma

Cada módulo es una app de Django en `backend/apps/<modulo>/` y una carpeta en `frontend/src/features/<modulo>/`.
Las dependencias van en un solo sentido (de arriba hacia abajo); un módulo nunca importa de uno que esté debajo.

```mermaid
flowchart TD
  core --> catalogos --> terceros --> cotizaciones --> proyectos
  proyectos --> costos
  proyectos --> facturacion --> recaudos
  costos & recaudos --> reportes
```

| Módulo (app) | Estado | Qué hace | Requerimientos | Etapa |
|---|---|---|---|---|
| `core` | Base hecha | Usuario, empresa (ZËO/JB), modelo base con auditoría, autenticación, roles, salud | RF-01, RF-02 | 0 |
| `catalogos` | Modelos hechos | Categorías de concepto, cuentas bancarias, parámetros tributarios con vigencia | RF-22, RF-51 | 0–1 |
| `terceros` | Modelos hechos | Clientes, contactos, proveedores, datos sensibles de proveedores | RF-10..13 | 1 |
| `cotizaciones` | Modelos hechos | Cotización, ítems, cálculo de totales, estados, aprobación | RF-20..27 | 2 |
| `proyectos` | Modelos hechos | Proyecto, desglose por categoría, programación (calendario) | RF-30..35 | 3 |
| `costos` | Modelos hechos | Costos por proyecto y proveedor, pagos a proveedores y su aplicación, cuentas por pagar | RF-40..44 | 4 |
| `facturacion` | Modelos hechos | Documentos de cobro (factura / cuenta de cobro), vencimientos | RF-50..54 | 5 |
| `recaudos` | Modelos hechos | Pagos recibidos, aplicación a documentos con retenciones, cartera y alertas | RF-60..65 | 6 |
| `reportes` | No creado | Rentabilidad, control de IVA, tablero. Sin tablas propias: consultas sobre los demás | RF-70..73 | 7 |
| `migracion` | No creado | Comando de importación de los Excel 2026 | RF-84 | 8 |
| `egresos` | No creado | Egresos generales y gastos fijos | RF-80 | 10 |
| `inventario` | No creado | Equipos propios, checklist por cotización | RF-81 | 12 |

"Modelos hechos" = tablas, restricciones y migraciones listas; **faltan** API, servicios, pantallas y pruebas de negocio.

## Detalle por módulo

### core
- `Usuario` (modelo propio desde el día 1, para poder extenderlo sin migraciones dolorosas).
- `Empresa`: ZEO (jurídica, responsable de IVA) y JB (natural, sin IVA). Todo registro de negocio la referencia.
- `ModeloBase`: `creado_en`, `actualizado_en`, `creado_por`, `actualizado_por`.
- API: `/api/v1/salud/`, `/api/v1/auth/{csrf,login,logout,yo}/`, `/api/v1/empresas/`.
- Comando `configurar_roles`: crea los grupos Administrador, Operación, Contabilidad.

### catalogos
- `CategoriaConcepto`: TRANSP, ASIST, EQPO, POSTPRO, FOTOS, VIDEO, ESPACIO. Se pueden agregar más.
- `CuentaBancaria`: BC (Bancolombia), RAPPI.
- `ParametroTributario`: IVA 19 %, RTE FTE 4 %, RTE ICA 0,966 % desde 2026-01-01, con base mínima opcional.
  Servicio a construir: `parametro_vigente(codigo, fecha)`.

### terceros
- `Cliente` (nombre único sin importar mayúsculas, documento único si existe, plazo de pago).
- `ContactoCliente`.
- `Proveedor` (condición de pago, días de crédito, categorías que presta).
- `ProveedorDatosSensibles` (1:1, permiso aparte).

### cotizaciones
- `Cotizacion` guarda copia de los % vigentes y los totales calculados.
- `CotizacionItem` con lado de venta (cantidad × días × tarifa) y lado de costo (fuente, proveedor, costo estimado).
- `services.py` (a construir): `calcular_totales`, `aprobar` (crea proyecto), `siguiente_numero`.

### proyectos
- `Proyecto` (opcionalmente 1:1 con cotización), `ProyectoDesglose`, `Programacion`.
- Guarda `anio`/`mes` además de fechas porque hay trabajos del Excel sin día exacto ("5 DIAS").

### costos
- `CostoProyecto` (una fila por proveedor + categoría), `PagoProveedor`, `PagoProveedorAplicacion`.
- Saldo por pagar = valor − Σ aplicaciones. Vencimiento = fecha + días de crédito del proveedor.

### facturacion
- `DocumentoCobro`: tipo, número único por empresa y tipo, fechas de emisión y vencimiento, subtotal, IVA, total
  (la base exige total = subtotal + IVA), retenciones esperadas, CUFE opcional, estado.

### recaudos
- `Recaudo` (dinero que entró) y `RecaudoAplicacion` (a qué documento, con qué retenciones).
- Saldo del documento = total − Σ(aplicado + retención fuente + retención ICA + otras deducciones).

### reportes (etapa 7)
- Rentabilidad por proyecto = `valor_neto` − Σ costos. Agregados por cliente/mes/empresa.
- IVA por mes de emisión. Tablero.
