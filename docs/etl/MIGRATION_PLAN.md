# Plan de migración progresiva

> Estado: **aprobado** (D-36, 08-dic-2026); etapas 2 y 3 terminadas, sigue el piloto (etapa 4). Reemplaza el §5 de `docs/DATA_MIGRATION.md` (que queda como
> antecedente). Orden por **dependencias reales**, no por hojas.

## 1. Etapas de trabajo

| Etapa | Qué | Sale de la etapa | Quién aprueba |
|---|---|---|---|
| **1. Arquitectura y mapeo** | Los 7 documentos de `docs/etl/` | Diseño y brechas aprobados | Andrés |
| **2. Ajustes de modelo** ✅ 8-dic | B-1…B-9 aprobados (`DATA_MODEL_REVIEW.md` §5, D-36), con migraciones no destructivas y pruebas. `VinculoCarga` pasa a la etapa 3 (es parte de la app `migracion`) | `check.ps1` en verde | Andrés |
| **3. Componentes del ETL** ✅ 8-dic | App `migracion`: extracción, perfiles, reglas, transformación, relaciones, validación, carga, reversión, reportes, 10 comandos (`ETL_EXECUTION_GUIDE.md`, `etl_declaracion` agregado con D-39). 93 pruebas con Excel **sintéticos** generados en la prueba (`apps/migracion/tests/libros.py`): ensayo, compuertas, definitivo, idempotencia y reversión de punta a punta. Ajustes frente al diseño en `ETL_ARCHITECTURE.md` §10; reglas y controles pendientes en `ETL_TRANSFORMATION_RULES.md` §10 y `DATA_VALIDATION.md` §7 | Pruebas en verde; ensayo sobre libros sintéticos | — |
| **4. Piloto (ensayo)** | Corrida sobre los Excel reales en la base de ensayo `zeo_migracion_ensayo` (local, nunca producción) | Reporte del piloto: conteos, cuadres, pendientes | Andrés |
| **5. Revisión con el cliente** | Homologaciones de clientes y proveedores, decisiones de los BLOQUEADOS y REVISAR críticos, respuestas P-xx | Decisiones registradas en `Decision`/`Homologacion` | Johan / administradora (a través de Andrés) |
| **6. Carga controlada** | Por fases (§2), cada una ensayo → revisión → definitivo, con respaldo antes de cada definitivo | Reporte final de migración | Andrés |
| **7. Corte** | Fecha desde la cual el Excel deja de usarse; lo nuevo solo en la plataforma | Acta de corte | Andrés y Johan |

## 2. Fases de carga (orden por dependencias)

Se adapta el orden propuesto (catálogos → clientes → proveedores → cotizaciones → proyectos → facturas → por pagar →
pagos → gastos → inventario → complementario) a lo que de verdad depende de qué:

| Fase | Contenido | Depende de | Fuente | Brechas que necesita | Pendientes del cliente que la afectan |
|---|---|---|---|---|---|
| **0** | Respaldo; verificar catálogos y maestros: empresas, categorías, cuentas (BC, RAPPI), parámetros tributarios vigentes; usuario técnico `migracion` | — | Semillas existentes | — | — |
| **1** | **Clientes** (desde homologaciones aprobadas) | 0 | Textos de 2026 GENERAL, INGRESOS | B-1, B-8 | P-49 (NIT, plazo: se completan después) |
| **2** | **Proveedores** (solo nombre) | 0 | PROV, EGRESOS | B-1, B-8 | P-37 |
| **3** | **Cotizaciones**: no hay historial (solo un ejemplo de formato). **No se carga nada**; se documenta | — | — | — | — |
| **4** | **Proyectos** + desglose + programación; proyectos "Saldo inicial 2025" | 1 | 2026 GENERAL ZËO/JB, INGRESOS (2025) | B-8 | P-35 (4 duplicados), P-26 aplicado (D-16), P-50 |
| **5** | **Documentos de cobro** (facturas y cuentas de cobro, anuladas, saldo inicial) → la cartera se calcula | 4 | 2026 GENERAL, INGRESOS, CONTROL IVA | B-2, B-6, B-7 | **P-54 (fechas de emisión)**, P-36, P-42, P-43 |
| **6** | **Costos** (cuentas por pagar) | 2, 4 | PROV 3–221 | B-5, B-9 | P-35, P-44 |
| **7** | **Recaudos** (pagos recibidos) y **pagos a proveedores** (pagos realizados que cuadran con costos) | 5, 6 | INGRESOS MES, 2026 GENERAL JB, EGRESOS MES, PROV 222–447 | B-3, B-4 | P-38, P-39, P-45, P-47 |
| **8** | **Egresos generales, gastos fijos y tesorería** (préstamo, traslados, pagos sin costo) | 2, 7 + módulo de la etapa 10 del roadmap (A-07, A-09) | EGRESOS MES, GASTOS FIJOS MES | A-07, A-09 | P-46, P-48 |
| **9** | **Inventario y equipos** | módulo de inventario (A-12) | INVENTARIO ZËO | A-12 | — |
| **10** | **Complementario**: tarifas (A-12), equipo propio (A-10), datos de identificación de clientes (P-49), datos sensibles de proveedores (cuando existan las autorizaciones, D-22/D-35) | según el caso | SERVICIOS, VALORESB.DATOS; formularios | A-10, A-12 | P-51 |

"Pagos recibidos y realizados" van juntos en la fase 7 porque ambos son aplicaciones sobre lo cargado en 5 y 6. Los
"gastos" (fase 8) esperan su módulo: mientras tanto sus datos están completos en staging, sin destino.

## 3. Piloto

1. Crear la base de ensayo **local** `zeo_migracion_ensayo` (copia del esquema con `migrate`, semillas y roles).
   `DATABASE_URL` de ensayo en `.env` local; nunca la de producción.
2. `etl_extraer` con los cuatro archivos permitidos (no `Proveedores.xlsx`).
3. `etl_transformar` → primer reporte: homologaciones propuestas, BLOQUEADOS, REVISAR por motivo.
4. Aprobar en el piloto solo las homologaciones obvias para probar el flujo de punta a punta (en el piloto las
   aprueba Andrés como prueba; las definitivas las confirma el cliente en la etapa 5).
5. `etl_cargar --fase 1..7` en modo **ensayo** (se revierte) y luego, en la base de ensayo, en definitivo para poder
   navegar la plataforma con los datos importados y comparar el tablero con el reporte.
6. Probar `etl_revertir` del lote y volver a cargar: el resultado debe ser idéntico (idempotencia).
7. Entregable: **reporte de migración** (filas procesadas, cargadas, pendientes por motivo, cuadres C-01…C-15).

## 4. Decisiones que se necesitan para pasar de etapa

| Para | Decisión | De quién |
|---|---|---|
| Etapa 2 | Aprobar las brechas a aprobar: VinculoCarga (B-1), forma de B-2, P-54 (B-6), A-03 (B-7), MarcaRevision genérica (B-8), por pagar por confirmar (B-9) | Andrés |
| Etapa 3 | Aprobar las reglas de dinero y estados: R-P3, R-G2, R-E1 | Andrés |
| Fase 5 definitiva | Fechas de emisión faltantes (P-54) | Administradora (portal DIAN) |
| Fase 5 (saldo inicial 2025) | ✅ Tarifas de 2025 (D-38). Falta: fecha y valores de la factura DIAN (P-54) y que la contadora confirme las retenciones de 2025 (P-80) | Administradora, contadora |
| Fase 7 (pagos a proveedores) | ✅ Tarifas 4 % / 6 % (D-39). Falta: formularios 350 (P-82), vigencias y bases (P-80), si ZËO es agente de ReteICA (P-81) | Contadora |
| Fase 4–7 definitiva | Homologaciones aprobadas; P-35, P-38, P-39 | Johan |
| Fase 8 | Módulo de egresos y tesorería (roadmap etapa 10); P-48 | Andrés, Johan |

## 5. Reversión y contingencia

- **Antes** de cada carga definitiva: `pg_dump` automático en `data/respaldos/`.
- **Revertir un lote** (`etl_revertir <lote>`): borra los objetos que el lote **creó**, en orden inverso de dependencias,
  solo si ninguno fue modificado en la plataforma después (`actualizado_por` ≠ `migracion`) ni tiene registros nuevos
  que dependan de él (p. ej. un recaudo registrado a mano). Si hay alguno, la reversión se detiene y lista los casos.
  Es el único borrado del ETL y su justificación es deshacer una importación; queda registrado en el lote.
- **Restaurar** el respaldo es el último recurso (si la reversión no es posible).

## 6. Después del corte

- El Excel queda de solo consulta (no se borra).
- Las marcas de revisión pendientes se trabajan desde la plataforma (bandeja "Por revisar").
- Si llega una versión corregida de un Excel ya cargado, se corre otra vez el ETL: carga lo nuevo, reporta lo cambiado
  y no sobrescribe (`ETL_ARCHITECTURE.md` §6).
