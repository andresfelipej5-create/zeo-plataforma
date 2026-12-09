# Módulos de la plataforma

Cada módulo es una app de Django en `backend/apps/<modulo>/` y una carpeta en `frontend/src/features/<modulo>/`.
Las dependencias van en un solo sentido (de arriba hacia abajo); un módulo nunca importa de uno que esté debajo.

```mermaid
flowchart TD
  core --> catalogos --> terceros --> cotizaciones --> proyectos
  proyectos --> costos
  proyectos --> facturacion --> recaudos
  costos & recaudos --> reportes
  terceros --> egresos
```

| Módulo (app) | Estado | Qué hace | Requerimientos | Etapa |
|---|---|---|---|---|
| `core` | Base + filtro de empresa | Usuario, empresa (ZËO/JB), modelo base con auditoría, autenticación, roles, salud, `FiltroEmpresaMixin` | RF-01, RF-02 | 0–1 |
| `catalogos` | API de lectura | Categorías de concepto, cuentas bancarias, parámetros tributarios con vigencia, `parametro_vigente()` | RF-22, RF-51 | 0–1 |
| `terceros` | API + pantallas | Clientes, contactos, proveedores (sin datos sensibles: E11-2) | RF-10..12 (RF-13 después) | 1 |
| `cotizaciones` | API + pantallas (🔶 P-08/09) | Cotización, ítems, cálculo de totales (día de viaje D-31), estados, aprobación, versiones (D-32) | RF-20..27 | 2 |
| `proyectos` | API + pantallas | Proyecto, desglose por categoría, programación (calendario), estados (D-20) | RF-30..35 | 3 |
| `costos` | API + pantallas (🔶 P-34) | Costos por proyecto y proveedor, pagos a proveedores y su aplicación, cuentas por pagar | RF-40..44 | 4 |
| `facturacion` | API + pantallas (🔶 P-07) | Documentos de cobro (factura / cuenta de cobro), IVA, vencimientos, retenciones esperadas | RF-50..54 | 5 |
| `recaudos` | API + pantallas (🔶 P-07) | Pagos recibidos, aplicación a documentos con retenciones, cuentas por cobrar con saldo | RF-60..65 | 6 |
| `reportes` | Cartera construida (🔶 P-34) | **Cartera** (centro de control, T-40): por cobrar, por pagar, resumen, flujo, alertas. Luego: rentabilidad, IVA, tablero. Sin tablas propias | RF-66..69, RF-74, RF-75 (RF-70..73 después) | 6–7 |
| `migracion` | ETL construido (sin pantallas; falta el piloto) | Importación de los Excel 2026 por capas (cruda, staging, operativa): homologaciones, decisiones, ensayo, carga con compuertas y reversión. Solo comandos `etl_*` y admin (`docs/etl/`). Depende de todas las apps; ninguna depende de ella | RF-84 | 8 |
| `egresos` | E10-1 y E10-2 construidos (API + pantallas) | Egresos generales con categoría (E10-1) y gastos fijos planeados vs pagados por mes (E10-2). Luego: tesorería (E10-3) | RF-80 | 10 |
| `inventario` | No creado | Equipos propios, checklist por cotización | RF-81 | 12 |

"Modelos hechos" = tablas, restricciones y migraciones listas; **faltan** API, servicios, pantallas y pruebas de negocio.

## Detalle por módulo

### core
- `Usuario` (modelo propio desde el día 1, para poder extenderlo sin migraciones dolorosas).
- `Empresa`: ZEO (jurídica, responsable de IVA) y JB (natural, sin IVA). Todo registro de negocio la referencia.
- `ModeloBase`: `creado_en`, `actualizado_en`, `creado_por`, `actualizado_por`.
- API: `/api/v1/salud/`, `/api/v1/auth/{csrf,login,logout,yo}/` (`yo` incluye `permisos`), `/api/v1/empresas/`.
- Comando `configurar_roles`: crea los grupos Administrador, Operación, Contabilidad.
- `filters.py`: `FiltroEmpresaMixin` / `filtrar_por_empresa()` aplican `?empresa=ZEO|JB|AMBAS` (código desconocido → 400).
- `mixins.py`: `AuditoriaMixin` (llena `creado_por`/`actualizado_por`), `SinBorrarMixin` (la API no acepta DELETE).
- Frontend: `features/empresa/` (selector ZËO/JB/Ambas en la barra superior, recordado en `localStorage`,
  hook `useEmpresa()` y `parametroEmpresa()` para las consultas); `usePermiso()` en `features/auth/`.

### catalogos
- `CategoriaConcepto`: TRANSP, ASIST, EQPO, POSTPRO, FOTOS, VIDEO, ESPACIO. Se pueden agregar más.
- `CuentaBancaria`: BC (Bancolombia), RAPPI.
- `ParametroTributario`: IVA 19 %, RTE FTE 4 %, RTE ICA 0,966 % desde 2026-01-01 y las mismas en 2025 (D-38), con
  base mínima opcional. Retención a proveedores por servicios: `RF_SERV_D` 4 % (declarante) y `RF_SERV_ND` 6 % (no
  declarante) desde 2025 (D-39; vigencias y bases por confirmar, P-80).
- `services.py`: `parametro_vigente(codigo, fecha)` (lanza `ParametroNoEncontrado`) y `parametros_vigentes(fecha)`.
- API de solo lectura (se administran en `/admin/`): `/categorias/`, `/cuentas/` (`?activo=true`),
  `/parametros-tributarios/` y `/parametros-tributarios/vigentes/?fecha=AAAA-MM-DD`.
- Frontend: `features/catalogos/api.ts` (`useCategorias`, `useCuentas`, caché 10 min).

### terceros
- `Cliente` (nombre único sin importar mayúsculas, documento único si existe, plazo de pago).
- `ContactoCliente` (con `activo`).
- `Proveedor` (condición de pago, días de crédito, categorías que presta).
- `ProveedorDatosSensibles` (1:1, permiso aparte). **Sin API todavía** (E11-2, P-22).
- `services.py`: `normalizar_nombre`, `normalizar_documento`, `calcular_dv_nit` (DIAN), `validar_documento`.
- API (sin DELETE: se desactiva con `activo=false`):
  - `/clientes/` — `?search=` (nombre, razón social, documento), `?activo=`, `?ordering=`; el detalle trae `contactos`.
  - `/contactos/` — `?cliente=<id>`, `?activo=`.
  - `/proveedores/` — `?search=`, `?activo=`, `?condicion_pago=`, `?categorias=<id>`; incluye `categorias_nombres`.
- Validaciones: nombre duplicado (sin importar mayúsculas) y documento duplicado con mensaje claro; NIT con DV
  calculado/validado (T-13); "A días de crédito" exige los días (T-14); un contacto no cambia de cliente.
- Frontend: `features/clientes/` (lista, ficha `/clientes/:id` con contactos, `/clientes/nuevo`),
  `features/proveedores/` (lista con filtro por lo que presta, ficha), `features/terceros/documento.ts` (común).
  Los botones de crear/editar se ocultan según permisos; Contabilidad ve los formularios en solo lectura.

### cotizaciones
- `Cotizacion` guarda copia de los % vigentes y los totales calculados.
- `CotizacionItem` con lado de venta (cantidad × valor unitario + 50 % por día de viaje, D-31; días normales solo
  informativos, T-27) y lado de costo (fuente, proveedor, costo estimado).
- `services.py`: `calcular_totales` (+ `total_item`, `costo_item`, margen esperado; `FACTOR_DIA_VIAJE`),
  `siguiente_numero`, `guardar_cotizacion` (solo borrador; reemplaza ítems), `cambiar_estado` (`TRANSICIONES`),
  `duplicar`, `ajustar` (nueva versión de una aprobada, D-32/T-45; `numero_base`, `familia`, `siguiente_version`).
  Reglas aisladas por confirmar: `retenciones_sumadas` (P-08), `prefijo_numero` (P-09).
  Al aprobar, `cambiar_estado` llama a las funciones registradas con `registrar_al_aprobar` (hoy:
  `proyectos.services.crear_desde_cotizacion`) dentro de la misma transacción (T-28). `aprobar/` acepta
  `{fecha_inicio, fecha_fin}` opcionales para el proyecto; el detalle trae `proyecto` (id o null).
- Estados: borrador → enviada → aprobada / rechazada; anulada desde borrador, enviada o rechazada (T-19, T-21);
  **reemplazada** cuando se aprueba una versión nueva (D-32). El detalle trae `version_anterior` y `versiones`.
- API (sin DELETE): `/cotizaciones/` — `?empresa=`, `?cliente=`, `?estado=`, `?anio=`, `?mes=`, `?desde=`, `?hasta=`,
  `?search=` (número, cliente, referencia, trabajo); detalle con `items`, `resumen_costos` y `documento` (datos para
  el documento del cliente); acciones `POST {id}/enviar|aprobar|rechazar|anular|duplicar|ajustar/` (anular exige
  `delete_cotizacion`); `POST vista-previa/` calcula sin guardar; `GET resumen/` (cantidad y valor por estado, con los
  mismos filtros; `selectors.resumen_cotizaciones`); `GET siguiente-numero/?empresa=&fecha=` (no reserva).
- Frontend `features/cotizaciones/`:
  - `CotizacionesPage` (historial): tarjetas de resumen, pestañas por estado con conteo, filtros por texto, cliente y
    período (`periodos.ts`), guardados en la URL (`?estado=&cliente=&periodo=&desde=&hasta=&q=&pagina=`).
  - `CotizacionFichaPage` (`/cotizaciones/nueva[?cliente=]`, `/cotizaciones/:id`): `FasesCotizacion` (preparar →
    enviar → respuesta, con «La aprobó / La rechazó»; «Ajustar (nueva versión)» si está aprobada), lista
    «Versiones», `CotizacionEditor` en 4 pasos con guías (`useAyudas`),
    `ItemsCotizacion` (operación visible por ítem), `SelectorCliente`, `ResumenTotales` (vista previa del servidor).
  - `CotizacionDocumentoPage` (`/cotizaciones/:id/documento`): documento imprimible con `LogoEmpresa`; sin costos.

### proyectos
- `Proyecto` (opcionalmente 1:1 con cotización), `ProyectoDesglose`, `Programacion` (con `activo`).
- Guarda `anio`/`mes` además de fechas porque hay trabajos del Excel sin día exacto ("5 DIAS"). Con
  `fecha_inicio`, el año y el mes salen de ella (T-30).
- `services.py`: `crear_desde_cotizacion` (T-28, T-29), `desglose_de_cotizacion` + `repartir` (mayor residuo, suma
  exacta; TODO P-08), `guardar_proyecto` (proyecto sin cotización: valor = Σ desglose, T-31; de cotización: valor y
  desglose fijos), `actualizar_desde_version` (D-32), `cambiar_estado` (iniciar/realizar/cancelar/reabrir, D-20,
  T-47), `agendar_rango` (máx. 62 días, salta los ya agendados). Registros para otros módulos (T-46):
  `registrar_al_cambiar_valor` y `registrar_al_cancelar`.
- `selectors.py`: `buscar_proyectos` ("rio septiembre": meses con letras → mes, 4 cifras → año, lo demás en cliente,
  referencia, descripción, N.º de cotización y notas) y `resumen_proyectos` (valor sin cancelados).
- API (sin DELETE): `/proyectos/` — `?empresa=`, `?cliente=`, `?estado=`, `?anio=`, `?mes=`, `?q=`; detalle con
  `desglose` y `programacion` (solo días vigentes); `GET resumen/`; `POST {id}/agendar/` `{desde, hasta, descripcion}`.
  `estado` y `cotizacion` son de solo lectura; el estado cambia con `POST {id}/iniciar|realizar|cancelar|reabrir/`
  (exige `change_proyecto`; cancelar falla si hay facturas vigentes).
  `/programacion/` — exige `?desde=&hasta=` o `?proyecto=`; `?empresa=`, `?activo=`; sin paginación; un día se quita
  con `PATCH {activo: false}` (T-32) y se mueve con `PATCH {fecha}` (no se repite fecha vigente en un proyecto).
  `GET /programacion/agenda/` — recordatorio: `{hoy, dias (hoy a +7, sin cancelados), sin_agendar}` (T-34).
  `POST /proyectos/` acepta `agendar: {desde, hasta, descripcion, hora_inicio, hora_fin}` (crear y agendar, T-33);
  `/proyectos/?agendado=false` = sin días en el calendario.
- Frontend: `features/proyectos/` — `ProyectosPage` (tarjetas, pestañas por estado incluido «En curso», búsqueda en
  lenguaje sencillo, cliente, mes y año en la URL), `ProyectoFichaPage` (`/proyectos/nuevo`, `/proyectos/:id`:
  `AccionesEstado` (botones de estado), `ProyectoForm` con
  desglose, `ProgramacionProyecto` para agendar del día X al Y y quitar días; `CostosProyecto` (etapa 4);
  `FacturasProyecto` (etapa 5: facturas del trabajo, lo que pagó el cliente, lo que falta y lo que queda sin facturar).
  `features/calendario/` — `CalendarioPage` (`/calendario?mes=AAAA-MM[&nuevo=AAAA-MM-DD]`, semanas de lunes a domingo,
  color por empresa, lista en celulares; `mes.ts`), `PanelNuevoTrabajo` (trabajo nuevo sin cotización o días para un
  proyecto existente, en pasos), `PanelDia` (mover/cambiar/quitar el día y datos básicos del trabajo), `CamposDias` +
  `dias.ts`; `components/PanelLateral`.
  `features/inicio/` — `InicioPage` («Su día»), `Recordatorio.tsx` (campana y aviso diario en `AppLayout`),
  `useRecordatorio` (visto por día en `localStorage`), `mensajes.ts` (frases), `voz.ts` + `BotonEscuchar`. Cotización aprobada: diálogo "¿Cuándo empieza el trabajo?" y botón «Ver el proyecto».

### costos (etapa 4 — construido)
- `CostoProyecto` (una fila por proveedor + categoría), `PagoProveedor`, `PagoProveedorAplicacion`; los dos primeros
  con `activo` (anular, no borrar; T-38).
- Saldo por pagar = valor − Σ aplicaciones de pagos **vigentes** (`selectors.con_saldo`). Vencimiento = fecha +
  días de crédito del proveedor; sin días de crédito, «sin fecha» (`fecha_vencimiento`, TODO P-34). «Vence pronto» =
  7 días (`DIAS_POR_VENCER`, D-19).
- `services.py`: `guardar_costo` (empresa = la del proyecto; con pagos no cambia proyecto/proveedor ni baja de lo
  pagado), `registrar_costos`, `anular_costo`, `sugerencias_de_cotizacion` (T-36), `registrar_pago_proveedor`
  (valor = Σ aplicaciones, una empresa, sin pasar saldos, `select_for_update`; T-37), `anular_pago`.
- API (sin DELETE): `/costos/` — `?proyecto=&proveedor=&categoria=&activo=&desde=&hasta=&con_saldo=&empresa=`,
  `?page_size=` hasta 500; `GET resumen/` (cantidad, valor, pagado, saldo; con proveedor + periodo = consolidado
  RF-44); `GET por-pagar/` (por proveedor: saldo, vencido, por vencer, sin fecha, próximo vencimiento);
  `GET sugeridos/?proyecto=`; `POST registrar-varios/` `{proyecto, costos: [...]}`; `POST {id}/anular/` (solo
  Administrador). `/pagos-proveedor/` — lista/detalle con `aplicaciones`, `?proveedor=&proyecto=&activo=&desde=&hasta=`;
  `POST` `{proveedor, fecha, cuenta, referencia, notas, aplicaciones: [{costo, valor}]}` (sin `valor`: lo suma el
  servidor); `POST {id}/anular/` (solo Administrador); no se editan.
- Frontend: `features/costos/` — `CostosProyecto` (sección en la ficha del proyecto: total, pagado, falta; «Traer
  los costos de la cotización»; agregar/corregir), `PanelCosto`, `PanelSugeridos`,
  `PanelPago` (marcar todo / por mes / algunos, abonos, una empresa por pago, frase de confirmación),
  `PanelDetallePago` (qué cubrió, anular), `PagosHechos` y `ConsolidadoProveedor` (se muestran en Cartera →
  «Pagos hechos y recibidos»), `frases.ts` (`fraseDeuda`), `fechas.ts`. `CostosPage` (`/costos`) ya solo redirige a
  Cartera (T-40). `features/proveedores/SelectorProveedor`. «Su día» muestra «Pagos a proveedores» si hay vencidos o
  por vencer.

### facturacion (etapa 5 — construido)
- `DocumentoCobro`: tipo, número único por empresa y tipo, fechas de emisión y vencimiento, subtotal, IVA, total
  (la base exige total = subtotal + IVA), retenciones esperadas, CUFE opcional y único si está lleno, estado
  (EMITIDO / ANULADO).
- `DocumentoCobroProyecto` (reparto, D-26/T-44): qué parte del subtotal es de cada trabajo; todo documento tiene al
  menos la fila de su proyecto principal. `DocumentoCobro.objects.cubren_proyecto(id)` = documentos que cubren un
  trabajo (para filtrar con subconsulta, sin duplicar sumas).
- `services.py` (T-41): `registrar_documento` (no a proyectos cancelados; valor > 0; número normalizado y único;
  `reparto` opcional validado por `validar_reparto`: mismo cliente y empresa, sin repetir, incluye el principal,
  subtotal = Σ), `anular_documento(documento, usuario, tiene_pagos)`, `normalizar_numero`, `facturado_del_proyecto`.
  Reglas: `plazo_de_pago` / `DIAS_PAGO_POR_DEFECTO` (D-18), `tipo_de_documento` y `calcular_iva` (D-15),
  `retenciones_esperadas` (P-07). Registra en proyectos `no_facturar_de_mas` y `no_cancelar_con_facturas` (T-46).
- API: `/documentos-cobro/` — lista/detalle `?proyecto=&cliente=&estado=&tipo=&desde=&hasta=&q=&empresa=`
  (`proyecto` incluye los consolidados); el detalle trae `reparto`; `POST`
  `{proyecto, numero, fecha_emision, subtotal | reparto: [{proyecto, valor}], dias_pago?, notas, cufe}` (IVA, total,
  vencimiento y retenciones los calcula el servidor; con `iva_dian`/`total_dian` exige que cuadren); `POST calcular/`
  vista previa sin guardar; `POST leer-dian/` (multipart `archivo`, permiso de registrar) lee el .zip de la factura
  electrónica y devuelve `{factura, plataforma, bloqueos, avisos}` sin guardar (E5-3, T-53). No se editan ni se borran.
- `dian.py` (E5-3): lector puro del .zip/XML UBL 2.1 de la DIAN (`leer_zip`, `leer_xml`, `ErrorArchivoDian`);
  `services.revisar_factura_dian` lo cruza con empresas, clientes, documentos y trabajos (`proyectos_para_factura`).
- Frontend `features/facturacion/`: `FacturacionPage` (`/facturacion`: por mes de emisión, estado y búsqueda; facturado
  y lo que falta por cobrar; tocar una abre su historial), `PanelDocumento` (registrar con vista previa del IVA,
  total, vencimiento y retenciones; casilla «cubre también otros trabajos de este cliente»; `CargaDian`: «Cargar el
  .zip de la DIAN» llena número, fecha, valor, plazo, notas y el trabajo, y muestra bloqueos), `FacturasProyecto`
  (ficha del proyecto; lo facturado sale del reparto con `facturadoAlTrabajo`), `obligacion.ts` (`aObligacion`).

### recaudos (etapa 6 — construido)
- `Recaudo` (dinero que entró; `activo`, `referencia`) y `RecaudoAplicacion` (a qué documento, con qué retenciones).
- Saldo del documento = total − Σ(aplicado + retención fuente + retención ICA + otras deducciones) de los recaudos
  **vigentes** (`selectors.con_saldo`, que también anota `recibido`, `retenido`, `retenido_fte/ica`).
  `sugerencia_de_pago` = retenciones esperadas pendientes + el resto en dinero.
- `services.py` (T-42): `registrar_recaudo` (un cliente, una empresa, documentos emitidos, sin pasar saldos,
  valor recibido = Σ dinero), `anular_recaudo`, `anular_documento` (verifica pagos y llama a facturación).
- API: `/recaudos/` — `?cliente=&activo=&cuenta=&desde=&hasta=&documento=&proyecto=&empresa=`; `POST` `{cliente, fecha,
  cuenta, referencia, notas, aplicaciones: [{documento, valor_aplicado, retencion_fuente, retencion_ica,
  otras_deducciones}]}` (sin valor recibido); `POST {id}/anular/` (Administrador).
  `/cuentas-por-cobrar/` — documentos con `recibido`, `retenido`, `saldo`, `estado_pago`, `dias`, `rango`, `sugerencia`;
  filtros de documentos + `?con_saldo=true`; detalle con `pagos`; `POST {id}/anular/` (Administrador, sin pagos vigentes).

### egresos (etapa 10 — E10-1 y E10-2 construidos)
- Depende de `core`, `catalogos` y `terceros`; no importa de `costos` (el aviso de costos pendientes lo hace la
  pantalla con la API de costos). `reportes` lo leerá en E10-4.
- `CategoriaEgreso`: IMPUESTOS, NOMINA, CONTABILIDAD, ARRIENDO, SERVICIOS, COMPRAS, CREDITOS, PROVEEDORES (pagos sin
  un trabajo), RETIROS (🔶 P-48) y OTROS; `descripcion` (ayuda) y `es_gasto_fijo` (ARRIENDO y SERVICIOS, para E10-2).
  Se administran en `/admin/` (se desactivan, no se borran).
- `Egreso`: empresa, fecha, categoría, concepto, valor (> 0, restricción en la base), cuenta (opcional = otro medio),
  proveedor (opcional) o `beneficiario` (texto), referencia, notas, `activo`, `origen_importacion`.
- `services.py` (T-51): `guardar_egreso` (empresa, categoría, cuenta y proveedor activos al elegirlos; un anulado no
  se edita) y `anular_egreso`. `selectors.resumen_egresos`: total y cantidad de los vigentes, anulados aparte y
  reparto por categoría.
- API: `/categorias-egreso/` (`?activo=&es_gasto_fijo=`, solo lectura); `/egresos/` —
  `?categoria=&proveedor=&cuenta=&activo=&desde=&hasta=&q=&empresa=`, `POST`/`PATCH` (empresa por código), sin DELETE;
  `GET resumen/`; `POST {id}/anular/` (Administrador).
- Frontend: `features/egresos/` — `/egresos` (menú «Egresos»): mes, categoría, estado y búsqueda; tarjeta «Salió en el
  mes» y barras «En qué se fue» (tocar una filtra); `PanelEgreso` para registrar o corregir, con frase de vista previa
  y aviso si el proveedor tiene costos de trabajos por pagar (esos van en Cartera › Por pagar).
- **Gastos fijos (E10-2, T-52)**: `GastoFijo` (empresa, categoría, concepto único por empresa, valor mensual,
  `dia_pago` 1–31, `activo`) y `GastoFijoMes` (lo planeado de un gasto en un mes; `periodo` = primer día, único por
  gasto y mes). `Egreso.gasto_fijo` (opcional) dice qué gasto paga; debe ser de la misma empresa y categoría.
  `services`: `guardar_gasto_fijo` (con pagos no cambia de empresa ni categoría), `preparar_mes` (copia el valor
  mensual a los gastos activos sin plan; nunca cambia un plan existente) y `planear_mes`. `selectors.gastos_fijos_del_mes`:
  planeado vs pagado (egresos vigentes del mes), estado PENDIENTE / PARCIAL / PAGADO / SIN_PLAN, `atrasado` (pasó el
  día de pago), `sin_planear` y `sin_asociar` (egresos de categorías de gasto fijo sin gasto elegido).
  API `/gastos-fijos/` (`?activo=&categoria=&empresa=`, sin paginar, sin DELETE), `GET mes/?periodo=AAAA-MM`,
  `POST preparar-mes/ {periodo, empresa}`, `POST {id}/plan/ {periodo, valor}`. Pantalla: pestaña «Gastos fijos del
  mes» en `/egresos?vista=gastos-fijos` (tarjetas, «Preparar el mes», «Registrar pago» por fila, `PanelGastoFijo`).

### reportes — Cartera (E6-5 construido; rentabilidad, IVA y tablero en la etapa 7)
- Sin tablas. Lee `costos`, `facturacion` y `recaudos` (T-40). Reglas comunes de vencimiento en
  `apps/core/vencimientos.py` (`DIAS_POR_VENCER` P-19, `estado_vencimiento`, `dias_de_mora`, `RANGOS_MORA`).
- `selectors.py`: `por_cobrar` y `por_pagar` (un mismo formato de «obligación»: documento, tercero, proyecto, fecha,
  vencimiento, total, pagado, saldo, estado, días, rango, antigüedad), `ordenar`, `totales`, `edades`, `por_tercero`
  (ranking por valor, antigüedad o vencimiento), `flujo_mensual` (6 meses: facturado, recaudado, costos, pagado),
  `proyeccion` (30 días), `alertas`, `movimientos_documento` / `movimientos_costo` + `con_saldo_corrido`.
- API (solo lectura; exige ver los módulos que reúne): `/cartera/resumen/`, `/cartera/por-cobrar/`,
  `/cartera/por-pagar/`, `/cartera/movimientos/?lado=COBRAR|PAGAR&id=`. Filtros comunes:
  `?empresa=&desde=&hasta=&proyecto=&cliente=&proveedor=&estado=&rango=&q=&orden=valor|antiguedad|vencimiento`.
- Frontend `features/cartera/`: `CarteraPage` (`/cartera?vista=resumen|cobrar|pagar|historial`, filtros en la URL y
  barra única), `VistaResumen` (frase, tarjetas, entradas/salidas por mes, próximos 30 días, alertas que llevan al
  detalle, rankings), `VistaLado` (por cobrar / por pagar: tarjetas, dona de estado y barras de edades que filtran al
  tocarlas, ranking con orden, lista; registrar pago), `PanelMovimientos` (historial con saldo corrido, anular
  factura), `PanelRecaudo`, `PanelDetalleRecaudo`, `HistorialRecaudos`, `frases.ts`, `filtros.ts`.
  Gráficos propios en `components/graficos/` (`GraficoColumnas`, `GraficoDona`, `BarrasHorizontales`, `escala.ts`),
  colores `--color-serie-cobrar/pagar` y `--color-dato-suave`; siempre con cifras escritas o tabla.
  «Su día» avisa «Lo que le deben» si hay facturas vencidas o por vencer. `api/dinero.ts` refresca todos los saldos
  al guardar un costo, factura o pago.
- Etapa 7: rentabilidad por proyecto = `valor_neto` − Σ costos; IVA por mes de emisión; tablero.
