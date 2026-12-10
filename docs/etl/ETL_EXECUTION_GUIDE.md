# Guía de ejecución del ETL

> Estado: **implementado** (etapa 3, 08-dic-2026), probado con libros sintéticos; falta el piloto con los Excel
> reales (etapa 4). Comandos de PowerShell desde `backend/` con el entorno activo.

## 1. Requisitos

- Entorno local listo (CLAUDE.md §11): PostgreSQL, `.venv`, `migrate`, `configurar_roles`.
- Para el piloto, base **de ensayo** `zeo_migracion_ensayo` y su `DATABASE_URL` en `.env` (nunca producción).
- Los Excel en `01_Fuentes_cliente/`: se leen en solo lectura y el ETL los copia a `data/originales/<sha256>.xlsx`.
- Variables opcionales en `.env` (ver `.env.example`):
  - `ETL_DATA_DIR`: carpeta de copias, reportes y respaldos; por defecto `data/` del repositorio.
  - `ETL_PG_DUMP`: ruta de `pg_dump.exe` si no está en el PATH. Sin `pg_dump`, la carga definitiva se niega.
- Para aprobar un ensayo, cargar en definitivo o revertir: un usuario del grupo **Administrador** (permiso
  `migracion.cargar_definitivo`). Los objetos creados quedan a nombre del usuario técnico `migracion`, que el ETL
  crea inactivo y sin contraseña.

## 2. Flujo

```powershell
# 1. Extraer: copia, hash y capa cruda. Repetirlo con el mismo archivo no hace nada (mismo hash).
python manage.py etl_extraer --archivo "<ruta>\CONTROL GENERAL  ZËO (persona juridica) 2026.xlsx" --codigo CG_ZEO
python manage.py etl_extraer --archivo "<ruta>\CONTROL GENERAL JB (persona natural) 2026.xlsx" --codigo CG_JB

# 2. Transformar: crea un lote nuevo con el staging y el reporte de pendientes.
python manage.py etl_transformar --corte 2026-12-06
#    -> imprime el número de lote, los conteos por estado y la ruta del reporte (data/reportes/lote_<n>/)

# 3. Revisar pendientes (§3): aprobar homologaciones, registrar decisiones y volver a transformar.
python manage.py etl_homologar --id <id> --usuario <admin>                       # aprueba lo propuesto
python manage.py etl_homologar --id <id> --destino "NOMBRE CORRECTO" --usuario <admin>
python manage.py etl_homologar --id <id> --rechazar --usuario <admin>
python manage.py etl_decidir --clave "<clave natural>" --campo <campo> --valor <valor> --motivo "P-xx: ..." --usuario <admin>
#    Retención declarada en el formulario 350 de cada mes (C-16, la entrega la contadora: P-82). Sin --valor, lista.
python manage.py etl_declaracion --periodo 2026-03 --valor 125000 --fuente "350 n.º ..." --usuario <admin>
python manage.py etl_transformar --corte 2026-12-06

# 4. Ensayo (por defecto): carga en una transacción, verifica contra la plataforma y revierte.
python manage.py etl_cargar --lote <n> --fase 1-7

# 5. Aprobar el ensayo (compuerta 1) y cargar en definitivo (respaldo pg_dump automático antes).
python manage.py etl_aprobar --lote <n> --usuario <admin>
python manage.py etl_cargar --lote <n> --fase 1-7 --definitivo --confirmar --usuario <admin>

# Estado, reporte y reversión
python manage.py etl_estado                     # archivos, lotes, homologaciones por aprobar
python manage.py etl_reporte --lote <n>         # regenera el reporte
python manage.py etl_revertir --lote <n> --usuario <admin> --confirmar
```

Código de salida: 0 = correcto; 1 = error (argumento, lote o usuario inexistente, encabezado no encontrado);
2 = el ensayo tuvo fallas (cuadres o controles con residual, conteos que no cierran, V-I, rechazos de un servicio) o la carga definitiva o la reversión se
negaron. Los mensajes van a la consola (logger `zeo.migracion`); el detalle de cada corrida queda en el lote
(`resultado_carga`, `controles`) y en su reporte.

**Compuertas de la carga definitiva** (`apps/migracion/carga.py`, `compuertas`):

1. Hay un ensayo correcto del mismo lote con las mismas fases.
2. Un administrador lo aprobó (`etl_aprobar`).
3. Las reglas, decisiones y homologaciones no cambiaron desde la transformación (`version_reglas`). Si cambiaron, se
   transforma y se ensaya de nuevo.
4. El usuario tiene `migracion.cargar_definitivo`.
5. Si se carga la fase 7: cada mes con retenciones a proveedores tiene lo declarado en el formulario 350
   (`etl_declaracion`, control C-16, D-39).
6. El respaldo `pg_dump` se hizo (`data/respaldos/antes_lote_<n>_<fecha>.dump`).

La contraseña de la base se pasa a `pg_dump` solo por variable de entorno del proceso; no se escribe en ningún archivo.

## 3. Revisar pendientes

El reporte del lote (`data/reportes/lote_<n>/`) tiene:

| Archivo | Contenido |
|---|---|
| `resumen.md` | Conteos por entidad y estado, controles C-01…C-15 con su residual (o "pendiente"), último ensayo o carga |
| `homologaciones.csv` | Id, texto de clientes y proveedores, destino propuesto, referencia, regla, apariciones, estado |
| `bloqueados.csv` | Registro, motivos y filas de origen (`CODIGO|hoja|fila`) |
| `revisar.csv` | Ídem para REVISAR |
| `sin_destino.csv` | Datos que esperan módulo (egresos, gastos fijos) |
| `excluidos.csv` | Totales, copias, filas de control (D-13) y exclusiones decididas |
| `conciliacion.csv` | Cada control con lo del Excel, lo de staging, las partidas que lo explican y el residual |

Los CSV usan `;` y UTF-8 con BOM (se abren directo en Excel). **Contienen nombres reales**: quedan en `data/`
(fuera de Git) y no se copian a `docs/`.

Las homologaciones y decisiones se registran con autor y fecha, con los comandos de §2 o en el **admin de Django**
(`/admin/migracion/`): acción «Aprobar» en homologaciones y alta de decisiones (una decisión nueva reemplaza a la
anterior del mismo registro y campo; la anterior queda como historial). Toda decisión exige justificación. Una
pantalla "Por revisar" para la administradora llega después (no bloquea la migración).

Campos de decisión que el ETL entiende (cualquier otro se guarda pero no cambia nada):

| Registro | Campos |
|---|---|
| Cualquiera | `excluir` (true), `sin_destino` (true), `motivos_resueltos` (lista de motivos) |
| Proyecto | `fecha_inicio`, `fecha_fin`, `dias` (lista), `valor_neto` |
| Documento | `fecha_emision`, `reemplazado_por` (anuladas, clave del documento), `subtotal` (saldo inicial); `subtotal_dian`, `iva_dian`, `total_dian` (valores de la factura electrónica, D-38: se comparan, no reemplazan) |
| Control C-16 (clave `C-16|AAAA-MM`) | `diferencia_explicada` (pesos de la diferencia con el formulario 350 que una persona explica) |
| Recaudo | `valor`, `fecha`, `cuenta`, `documentos` (lista de números); cobro sin documento: `medio` (EFECTIVO o CANJE) |
| Costo | `proyecto` (clave del trabajo), `categoria`, `valor`, `fecha` |

El valor decidido reemplaza el leído del Excel; el leído queda en `originales` como `regla_<campo>`.

## 4. Problemas frecuentes

| Síntoma | Causa | Qué hacer |
|---|---|---|
| `Encabezado no encontrado en «hoja»: VT NETO` | El archivo cambió de formato | Ajustar el perfil de la hoja (`perfiles.py`) o pedir el formato anterior; nunca leer por letra |
| Muchos BLOQUEADOS por `tercero_sin_homologar` | Homologaciones sin aprobar | Revisar `homologaciones.csv` y `etl_homologar` |
| `nombre_ya_existe_en_plataforma` | Ya hay un tercero con ese nombre creado a mano | Homologar con `--destino-id` al tercero existente |
| `sin_parametro_tributario` | No hay tarifas vigentes en la fecha del documento (hay desde 2025, D-38) | Revisar `ParametroTributario` en el admin |
| `sin_valores_dian` (saldo inicial) | Faltan subtotal, IVA y total de la factura electrónica (P-54) | `etl_decidir` con `subtotal_dian`, `iva_dian`, `total_dian` |
| `difiere_de_factura_dian` | La DIAN no coincide con lo que calcula la plataforma | No se carga: revisar con Andrés (cambiar la fórmula es decisión suya, D-38) |
| `retencion_no_declarante` | El pago cuadró con la tarifa del 6 % | Se carga por revisar; confirmar con la contadora (P-80) |
| Compuerta C-16 | Falta lo declarado en el 350 de algún mes | `etl_declaracion` con lo que entregue la contadora (P-82) y transformar otra vez |
| C-16 con residual | Lo declarado no coincide con lo que carga la migración | Investigar; si la diferencia tiene explicación, `etl_decidir --clave "C-16|AAAA-MM" --campo diferencia_explicada` |
| `etl_cargar --definitivo` se niega | Falta una compuerta (§2) | El mensaje dice cuál |
| Ensayo con `conflictos` (no lo hacen fallar) | Un registro ya cargado cambió en el Excel o por una decisión | No se sobrescribe: revisar y corregir a mano en la plataforma |
| `etl_revertir` se detiene | Algo importado fue editado en la plataforma o tiene registros nuevos encima | Resolver esos casos a mano (se listan) o restaurar el respaldo |
| `No se encontró pg_dump` | `pg_dump` no está en el PATH | Configurar `ETL_PG_DUMP` en `.env` |
| Archivo prohibido | Se pasó `Proveedores.xlsx` | No se procesa (D-35) |

## 5. Agregar una fuente o un archivo nuevo

1. Archivo del mismo tipo (otro año o mes): `etl_extraer` con el mismo `--codigo`; el perfil lo lee.
2. Hoja nueva: crear un `Perfil` en `apps/migracion/perfiles.py` (encabezados esperados, columnas, secciones), su
   constructor en `transformacion.py` y su cargador en `carga.py`; pruebas con libros sintéticos en
   `apps/migracion/tests/libros.py`.
3. Actualizar `DATA_MAPPING.md`.
