import type { Tono } from '../../components/Insignia'

export type EstadoPago = 'PAGADO' | 'VENCIDO' | 'POR_VENCER' | 'AL_DIA' | 'SIN_FECHA'

/** Cómo se ve cada estado de pago de un costo (color + texto, nunca solo color). */
export const ESTADOS_PAGO: Record<EstadoPago, { etiqueta: string; tono: Tono }> = {
  PAGADO: { etiqueta: 'Pagado', tono: 'exito' },
  VENCIDO: { etiqueta: 'Vencido', tono: 'peligro' },
  POR_VENCER: { etiqueta: 'Vence pronto', tono: 'alerta' },
  AL_DIA: { etiqueta: 'Por pagar', tono: 'neutro' },
  SIN_FECHA: { etiqueta: 'Por pagar (sin fecha)', tono: 'neutro' },
}

/** Lo que se le debe a un proveedor por un proyecto y un concepto. Pagado y saldo los calcula el servidor. */
export interface Costo {
  id: number
  proyecto: number
  proyecto_cliente: string
  proyecto_referencia: string
  proyecto_descripcion: string
  /** La empresa que paga (B-5); casi siempre la del trabajo. */
  empresa: number
  empresa_codigo: 'ZEO' | 'JB'
  proveedor: number
  proveedor_nombre: string
  categoria: number
  categoria_nombre: string
  descripcion: string
  valor: string
  /** Fecha del servicio (base del vencimiento). */
  fecha: string
  numero_documento: string
  notas: string
  activo: boolean
  pagado: string
  saldo: string
  /** Fecha + días de crédito del proveedor; null si el proveedor no tiene días de crédito (P-34). */
  vencimiento: string | null
  estado_pago: EstadoPago
  /** El Excel lo daba por pagado sin un pago que lo pruebe (B-9, T-49): no suma en lo que se debe. */
  por_confirmar: boolean
  creado_en: string
}

export interface DatosCosto {
  proyecto: number
  /** La empresa que paga; si no se envía, la del trabajo. */
  empresa?: number | null
  proveedor: number | null
  categoria: number | null
  descripcion: string
  valor: string
  fecha: string
  numero_documento: string
  notas: string
}

export interface ResumenCostos {
  cantidad: number
  valor: string
  pagado: string
  saldo: string
}

/** Costo sugerido desde la cotización: uno por proveedor + concepto. */
export interface CostoSugerido {
  proveedor: number
  proveedor_nombre: string
  proveedor_activo: boolean
  categoria: number
  categoria_nombre: string
  descripcion: string
  valor: string
  fecha: string
  /** Ítems con proveedor que no tenían costo estimado: hay que escribir el valor. */
  items_sin_costo: number
  /** Ya hay un costo vigente de ese proveedor y concepto en el proyecto. */
  ya_registrado: boolean
}

export interface ProveedorPorPagar {
  proveedor: number
  proveedor_nombre: string
  condicion_pago: string
  dias_credito: number | null
  costos: number
  saldo: string
  vencido: string
  por_vencer: string
  sin_fecha: string
  proximo_vencimiento: string | null
}

export interface CuentasPorPagar {
  hoy: string
  dias_por_vencer: number
  saldo: string
  vencido: string
  por_vencer: string
  sin_fecha: string
  proveedores: ProveedorPorPagar[]
}

export interface AplicacionPago {
  costo: number
  valor: string
  retencion_fuente: string
  retencion_ica: string
  costo_descripcion: string
  categoria_nombre: string
  proyecto: number | null
  proyecto_cliente: string
  proyecto_referencia: string
}

export interface Pago {
  id: number
  empresa_codigo: 'ZEO' | 'JB'
  proveedor: number
  proveedor_nombre: string
  fecha: string
  valor: string
  cuenta: number | null
  cuenta_nombre: string
  referencia: string
  notas: string
  activo: boolean
  aplicaciones: AplicacionPago[]
  creado_en: string
}

export interface DatosPago {
  proveedor: number
  fecha: string
  cuenta: number | null
  referencia: string
  notas: string
  /** `valor`: dinero que sale. Las retenciones que se le practican al proveedor bajan lo que se le debe (B-4). */
  aplicaciones: { costo: number; valor: string; retencion_fuente?: string; retencion_ica?: string }[]
}

/** "Asistencia · Asistente Ana" o solo el concepto. */
export function nombreCosto(c: Pick<Costo, 'categoria_nombre' | 'descripcion'>): string {
  return [c.categoria_nombre, c.descripcion].filter(Boolean).join(' · ')
}

/** "RIO · MARCA X" para decir de qué trabajo es un costo. */
export function nombreTrabajo(c: Pick<Costo, 'proyecto_cliente' | 'proyecto_referencia'>): string {
  return [c.proyecto_cliente, c.proyecto_referencia].filter(Boolean).join(' · ')
}
