import type { CodigoEmpresa } from '../empresa/EmpresaContext'

/** Montos como texto decimal de la API ("190000.00"): se muestran con `formatoPesos`, nunca se suman con float. */
export type Monto = string

export const VER_TRIBUTARIO = 'tributario.view_perfiltributario'

export type Impuesto =
  | 'IVA'
  | 'RETEFUENTE'
  | 'RETEIVA'
  | 'RENTA'
  | 'AUTORRETENCION'
  | 'ICA'
  | 'RETEICA'
  | 'INC'
  | 'RST'

export const NOMBRE_IMPUESTO: Record<Impuesto, string> = {
  IVA: 'IVA',
  RETEFUENTE: 'Retención en la fuente',
  RETEIVA: 'Retención de IVA',
  RENTA: 'Renta',
  AUTORRETENCION: 'Autorretención de renta',
  ICA: 'ICA (industria y comercio)',
  RETEICA: 'Retención de ICA',
  INC: 'Impuesto al consumo',
  RST: 'Régimen simple',
}

export interface EmpresaTributaria {
  codigo: CodigoEmpresa
  nombre: string
  tipo_persona: 'JURIDICA' | 'NATURAL'
  responsable_iva: boolean
  perfil_creado: boolean
  faltantes: number
}

export type EstadoObligacion =
  | 'PAGADA'
  | 'DECLARADA'
  | 'POR_VERIFICAR'
  | 'VENCIDA'
  | 'PROXIMA'
  | 'PENDIENTE'
  | 'SIN_FECHA'

export interface Componente {
  concepto: string
  signo: '+' | '-' | '='
  valor: Monto | null
  origen: string
}

export interface Obligacion {
  id: number
  nombre: string
  impuesto: Impuesto
  periodicidad: string
  periodo_inicio: string
  periodo_fin: string
  cuota: number
  fecha_vencimiento: string | null
  origen: 'CALENDARIO' | 'MANUAL'
  fuente_fecha: string
  fecha_por_validar: boolean
  estado_registrado: string
  estado: EstadoObligacion
  estimado: Monto | null
  estimado_por_validar: boolean
  motivo_estimado: string
  detalle_estimado: Componente[]
  valor_declarado: Monto | null
  fecha_presentacion: string | null
  numero_formulario: string
  pagado: Monto
  saldo: Monto
  ajuste: Monto
  nota_ajuste: string
  en_curso: boolean
  reserva: TipoReserva
  notas: string
}

export interface PagoObligacion {
  id: number
  fecha: string
  valor: Monto
  referencia: string
  activo: boolean
  egreso: number | null
  desde_reserva: boolean
}

export interface DetalleObligacion extends Obligacion {
  pagos: PagoObligacion[]
  calculo_al_declarar: { fecha: string; declarado: string; estimado: { valor: string | null } } | null
  vencimiento_oficial: { fuente: string; url: string; estado: string; digitos: string } | null
  empresa: CodigoEmpresa
}

export interface Alerta {
  clave: string
  tono: 'peligro' | 'alerta' | 'neutro' | 'exito'
  titulo: string
  mensaje: string
  seccion: Vista
}

export interface Indicador {
  valor: Monto | number
  anterior?: Monto
  variacion?: string | null
  por_revisar?: Monto
}

export interface MesSerie {
  mes: string
  nombre: string
  ventas: Monto
  iva_generado: Monto
  iva_descontable: Monto
  iva_descontable_por_revisar: Monto
  iva_estimado: Monto
  retenciones_recibidas: Monto
  retenciones_practicadas: Monto
}

export type TipoReserva = 'IVA' | 'RETENCIONES' | 'RENTA' | 'ICA' | 'OTRA'

export const NOMBRE_RESERVA: Record<TipoReserva, string> = {
  IVA: 'Reserva de IVA',
  RETENCIONES: 'Reserva de retenciones',
  RENTA: 'Reserva de renta',
  ICA: 'Reserva de ICA',
  OTRA: 'Otra reserva',
}

export interface Reserva {
  id: number
  tipo: TipoReserva
  nombre: string
  cuenta: string
  apartado: Monto
  transferido: Monto
  retirado: Monto
  pagado: Monto
  entradas: Monto
  salidas: Monto
  saldo: Monto
  recomendado: Monto
  diferencia: Monto
}

export interface Tablero {
  hoy: string
  rango: { desde: string; hasta: string }
  rango_anterior: { desde: string; hasta: string }
  claves: {
    debo: Monto
    debo_por_validar: boolean
    obligaciones_pendientes: number
    sin_fecha: number
    obligaciones_creadas: boolean
    reservado: Monto
    recomendado: Monto
    diferencia: Monto
    con_soporte_bancario: Monto
    proximas: Obligacion[]
  }
  indicadores: Record<
    | 'iva_generado'
    | 'iva_recaudado'
    | 'iva_descontable'
    | 'iva_estimado'
    | 'retenciones_recibidas'
    | 'retenciones_practicadas'
    | 'ventas'
    | 'retenciones_por_pagar'
    | 'dinero_reservado'
    | 'proximas_obligaciones',
    Indicador
  >
  serie: MesSerie[]
  comparativo_obligaciones: { impuesto: Impuesto; saldo: Monto }[]
  reservas: Reserva[]
  alertas: Alerta[]
}

export interface DocumentoIva {
  id: number
  numero: string
  tipo: string
  cliente: string
  fecha: string
  vencimiento: string
  subtotal: Monto
  iva: Monto
  total: Monto
  tarifa: string | null
  estado: string
}

export interface PagoIva {
  aplicacion: number
  recaudo: number
  fecha: string
  cliente: string
  documento_id: number
  documento: string
  total_documento: Monto
  iva_documento: Monto
  recibido: Monto
  cubierto: Monto
  iva: Monto
  modo: 'PROPORCIONAL' | 'IVA_PRIMERO' | 'IVA_AL_FINAL'
}

export type EstadoCompra = 'POTENCIAL' | 'NO_DESCONTABLE' | 'PENDIENTE' | 'VALIDADO' | 'RECHAZADO'

export interface CompraIva {
  id: number
  numero: string
  proveedor: string
  nit: string
  concepto: string
  categoria: string
  fecha: string
  periodo_descuento: string
  subtotal: Monto
  iva: Monto
  total: Monto
  electronica: boolean
  estado: EstadoCompra
  revisada: boolean
  motivo: string
}

export interface CuentaIva {
  periodo: { inicio: string; fin: string; nombre: string; periodicidad: string }
  generado: Monto
  base_gravada: Monto
  descontable_validado: Monto
  descontable_por_revisar: Monto
  retenciones_iva: Monto
  ajuste: Monto
  nota_ajuste: string
  estimado: Monto
  a_pagar: Monto
  saldo_a_favor: Monto
  recaudado: Monto
  por_validar: boolean
  motivos: string[]
  componentes: Componente[]
  reglas: ReglaExplicada[]
}

export interface DatosIva {
  aplica: boolean
  periodicidad: string
  periodicidad_supuesta: boolean
  generado: {
    ventas: Monto
    base_gravada: Monto
    iva: Monto
    documentos: DocumentoIva[]
    anulados: DocumentoIva[]
    por_tarifa: { tarifa: string; base: Monto; iva: Monto; cantidad: number }[]
  }
  recaudado: {
    iva: Monto
    recibido: Monto
    pagos: PagoIva[]
    sin_factura: Record<string, string | null>[]
  }
  por_recaudar: {
    iva_pendiente: Monto
    documentos: {
      id: number
      numero: string
      cliente: string
      fecha: string
      vencimiento: string
      total: Monto
      saldo: Monto
      iva: Monto
      iva_pendiente: Monto
    }[]
  }
  descontable: {
    procedente: Monto
    potencial: Monto
    pendiente: Monto
    no_descontable: Monto
    total_iva_compras: Monto
    facturas: CompraIva[]
  }
  periodos: CuentaIva[]
}

export type EstadoVerificacion = 'PENDIENTE' | 'CERTIFICADO' | 'VERIFICADA' | 'RECHAZADA'

export interface RetencionRecibida {
  aplicacion: number
  fecha: string
  cliente: string
  nit_cliente: string
  documento_id: number | null
  documento: string
  valor_facturado: Monto | null
  iva: Monto
  base: Monto
  retencion_fuente: Monto
  retencion_ica: Monto
  retencion_iva: Monto
  otras_sin_clasificar: Monto
  tarifa_fuente: string | null
  tarifa_ica: string | null
  neto_recibido: Monto
  estado: EstadoVerificacion
  soporte: string
}

export interface RetencionPracticada {
  origen: 'COSTO' | 'EGRESO'
  id: number
  fecha: string
  beneficiario: string
  identificacion: string
  documento: string
  concepto: string
  base: Monto
  retencion_fuente: Monto
  retencion_ica: Monto
  tarifa_fuente: string | null
  estado: EstadoObligacion | 'SIN_OBLIGACION'
}

export interface DatosRetenciones {
  recibidas: {
    fuente: Monto
    ica: Monto
    iva: Monto
    otras_sin_clasificar: Monto
    total: Monto
    sin_verificar: number
    retenciones: RetencionRecibida[]
  }
  practicadas: { fuente: Monto; ica: Monto; total: Monto; retenciones: RetencionPracticada[] }
  por_pagar: Monto
  obligaciones: Obligacion[]
  agente_retenedor: boolean
}

export interface Aplicable {
  impuesto: Impuesto
  aplica: 'si' | 'no' | 'por_validar'
  motivo: string
  falta: string[]
}

export interface ReglaExplicada {
  codigo: string
  nombre: string
  valor: string
  unidad: 'PORCENTAJE' | 'PESOS' | 'UVT'
  vigente_desde: string
  vigente_hasta: string | null
  fuente: string
  url: string
  estado: 'VERIFICADA' | 'POR_VALIDAR' | 'DEROGADA'
  version: number
}

export interface Perfil {
  creado: boolean
  regimen: 'ORDINARIO' | 'SIMPLE'
  gran_contribuyente: boolean
  periodicidad_iva: '' | 'BIMESTRAL' | 'CUATRIMESTRAL'
  agente_retenedor: boolean
  autorretenedor: boolean
  responsable_ica: boolean
  municipio_ica: string
  actividad_economica: string
  periodicidad_ica: '' | 'BIMESTRAL' | 'ANUAL'
  agente_reteica: boolean
  responsable_inc: boolean
  responsabilidades_rut: string[]
  fecha_rut: string | null
  campos_por_validar: string[]
  notas: string
  actualizado_en: string | null
}

export interface DatosPerfil {
  empresa: {
    codigo: CodigoEmpresa
    nombre: string
    tipo_persona: 'JURIDICA' | 'NATURAL'
    numero_documento: string
    digito_verificacion: string
    responsable_iva: boolean
  }
  perfil: Perfil
  aplicables: Aplicable[]
  responsabilidades_conocidas: Record<string, string>
  uvt: ReglaExplicada | null
  umbral_iva_bimestral: ReglaExplicada | null
}

export interface DatosReservas {
  reservas: Reserva[]
  sin_reserva: { tipo: TipoReserva; recomendado: Monto }[]
  recomendado: Monto
  reservado: Monto
  con_soporte_bancario: Monto
  utilizado: Monto
  retirado: Monto
  diferencia: Monto
  sobrante: Monto
  obligaciones: Obligacion[]
}

export type TipoMovimiento = 'APARTADO' | 'TRANSFERENCIA' | 'RETIRO' | 'PAGO_IMPUESTO'

export const NOMBRE_MOVIMIENTO: Record<TipoMovimiento, string> = {
  APARTADO: 'Apartado (anotado)',
  TRANSFERENCIA: 'Transferencia',
  RETIRO: 'Retiro',
  PAGO_IMPUESTO: 'Pago de impuesto',
}

export interface MovimientoReserva {
  id: number
  fecha: string
  tipo: TipoMovimiento
  valor: Monto
  entrada: boolean
  descripcion: string
  referencia: string
  activo: boolean
  motivo_anulacion: string
  es_pago: boolean
  registrado_por: string
}

export interface DatosHistorico {
  agrupacion: Agrupacion
  periodos: PeriodoHistorico[]
  cambios: string[]
}

export type Agrupacion = 'mes' | 'bimestre' | 'cuatrimestre' | 'anio'

export interface PeriodoHistorico {
  periodo: { inicio: string; fin: string; nombre: string }
  ventas: Monto
  iva_generado: Monto
  iva_descontable: Monto
  iva_estimado: Monto
  retenciones_recibidas: Monto
  retenciones_practicadas: Monto
  impuestos_pagados: Monto
  reservado: Monto
  variacion: Record<string, string | null>
}

export interface Simulacion {
  es_proyeccion: true
  base: { desde: string; hasta: string; ventas_promedio: Monto; proporcion_iva: string }
  crecimiento: string
  meses: (MesSerie & { reservar_acumulado: Monto })[]
  totales: Record<string, Monto>
  hipotesis: string[]
  limitaciones: string[]
}

export type Vista =
  | 'resumen'
  | 'iva'
  | 'retenciones'
  | 'otros'
  | 'reservas'
  | 'calendario'
  | 'historico'
  | 'simulador'
  | 'perfil'
