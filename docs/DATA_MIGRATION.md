# Migración de datos desde Excel

> **07-dic-2026: el diseño vigente del ETL está en [`docs/etl/`](etl/)** (arquitectura, revisión del modelo, mapeo,
> reglas, validación, plan y guía). Este documento queda como antecedente; su §4 (supuestos del importador v1) y §5
> (estrategia) los reemplazan `etl/ETL_TRANSFORMATION_RULES.md` y `etl/MIGRATION_PLAN.md`.

## 1. Fuentes

| Archivo | Hojas que se migran | Hojas que NO se migran (y por qué) |
|---|---|---|
| CONTROL GENERAL ZËO (persona juridica) 2026.xlsx | 2026 GENERAL (proyectos + facturas + pagos), PROV (costos + pagos a proveedores) | CARTERA (es una copia de 2026 GENERAL), INGRESOS MES y CONTROL IVA (se recalculan), BALANCE (de la contadora), EGRESOS MES y GASTOS FIJOS MES (**se migran**: primera versión, D-21; etapa 10), SERVICIOS y VALORESB.DATOS (referencia), INVENTARIO ZÊO (módulo posterior) |
| CONTROL GENERAL JB (persona natural) 2026.xlsx | 2026 GENERAL | CARTERA (copia) |
| Proveedores.xlsx | **Ninguna por ahora** (P-22). Solo nombres y documento si se aprueba | Datos personales y bancarios |
| Ejemplo Cotizacion.xlsx | Ninguna (es el modelo del formato) | — |

Los archivos originales **no se modifican** y se guardan en `data/` (fuera de Git).

## 2. Punto de partida

Ya existe un importador v1 (`tools/importador_v1/importar_excel.py`, SQLite) que resolvió la lectura y la limpieza.
Resultado sobre los Excel de diciembre 2026: 105 trabajos ZËO, 52 JB, 191 filas PROV, 47 clientes, 35 proveedores,
112 alertas. Reglas que ya implementa (reutilizar):

- **Bancos**: `BC`, `B/C`, `BAN/COLOMBIA`, `BANCOLOMBIA` → BC; `RAPPI`, `RAPPY` → RAPPI.
- **Fechas en texto**: `15/04/26` y `P06/03/26` como día/mes/año; la `P` se guarda aparte (P-01).
  Las ilegibles (`10/0142026`) quedan vacías con alerta.
- **Día del trabajo** de FECHA TRABAJO; **mes** del título de la sección (ENERO, FEBRERO…). "5 DIAS" → sin día exacto.
- **Cliente/referencia**: `JUAN MOORE (KOAJ)` y `FUSION/ARTURO CALLE` → cliente + referencia. Alias unificados
  (No30 / N0 30 / NO 30; LISSA / LISA PALOMONO; RIO. / RIO; STUDIO33 / STUDIO 33).
- **Documentos**: `ZEO 96` → ZEO96; `CC OO1` → CC001.
- Ignorar filas TOTAL MES y todo lo que hay bajo TOTAL AÑO (en ZËO hay una copia vieja de noviembre).
- La hoja PROV de ZËO trae proveedores de trabajos de JB: se enlazan al trabajo de JB.

## 3. Correspondencia Excel → modelo

| Excel (2026 GENERAL) | Modelo |
|---|---|
| FECHA TRABAJO + sección de mes | `Proyecto.fecha_inicio`, `anio`, `mes`, `dias_texto_origen` |
| CLIENTE/REFERENCIA | `Cliente` (buscar o crear) + `Proyecto.referencia` |
| CONCEPTO | Se deduce del desglose; texto original en `Proyecto.notas` |
| VT NETO / VALOR TOTAL | `Proyecto.valor_neto` |
| TRANSP, ASIST, EQPO, POST PRO, FOTOS, VIDEO | `ProyectoDesglose` (una fila por categoría con valor) |
| No FAC, V FAC, IVA, FECHA RAD | `DocumentoCobro` (tipo según prefijo ZEO/CC, `fecha_emision` = FECHA RAD) |
| V RECIBIDO, FECHA PAG, ING PAGO | `Recaudo` + `RecaudoAplicacion` (retenciones = facturado − recibido si está en el rango esperado) |
| NOTAS | `Proyecto.notas` |
| fila de origen | `origen_importacion` = "archivo|hoja|fila" |

| Excel (PROV) | Modelo |
|---|---|
| Proveedor | `Proveedor` (buscar o crear por nombre) |
| Fila con desglose | Un `CostoProyecto` por categoría con valor |
| FECHA PAGO | `PagoProveedor` + `PagoProveedorAplicacion` (solo si la fecha es un pago real: depende de P-01) |
| No CC/FAC | `CostoProyecto.numero_documento` |

## 4. Supuestos del importador v1 que hay que confirmar antes de migrar

1. BC = Bancolombia y RAPPI = RappiPay (P-04).
2. Si lo recibido es menor que lo facturado hasta en 11 % del neto, la diferencia son retenciones y el documento
   queda pagado; si es más, queda saldo.
3. Con FECHA PAG pero sin valor recibido, se asumió pago completo.
4. En ZËO, si V FAC está vacío, se calculó neto + 19 %.
5. Todo es del año 2026 (P-29).
6. Trabajos sin factura (P-02) y duplicados ZËO/JB (P-03) **no se resuelven solos**.

## 5. Estrategia

1. **Comando de Django** `python manage.py importar_excel --zeo <ruta> --jb <ruta> [--aplicar]` en la app
   `migracion` (etapa 8). Sin `--aplicar` hace un **ensayo**: corre todo dentro de una transacción que se revierte y
   produce el reporte.
2. **Idempotente**: usa `origen_importacion` para no duplicar si se corre dos veces.
3. **Reporte** (Markdown + CSV en `data/`) con conteos, totales por empresa y mes, y alertas por tipo.
4. **Cuadre** obligatorio antes de aplicar en producción:
   - Σ valor neto por empresa y mes = Excel (excluyendo filas TOTAL).
   - Σ facturado y Σ recibido por empresa = Excel.
   - Cartera por cliente ≈ hoja CARTERA (diferencias explicadas).
   - Σ PROV por proveedor = Excel.
5. **Revisión con Johan** de la lista de clientes y proveedores resultantes (posibles duplicados por nombre).
6. Cargar primero en desarrollo, luego en producción. Después de la migración, **el Excel deja de usarse**
   (fecha de corte a acordar); lo nuevo se registra solo en la plataforma.

## 6. Pruebas de la migración

- Pruebas unitarias de cada regla de limpieza (bancos, fechas, cliente/referencia, documentos) con casos del
  reporte v1 (sin datos sensibles).
- Prueba de integración con un Excel pequeño **sintético** creado en la prueba (openpyxl), nunca con los reales.
- Prueba de idempotencia (correr dos veces no duplica).
