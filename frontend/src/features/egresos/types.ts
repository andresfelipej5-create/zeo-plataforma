import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type { FacturaDian } from '../facturacion/types'

/** Para qué salió el dinero. `descripcion` ayuda a elegirla; `es_gasto_fijo` = se planea cada mes (E10-2). */
export interface CategoriaEgreso {
  id: number
  codigo: string
  nombre: string
  descripcion: string
  es_gasto_fijo: boolean
  orden: number
  activo: boolean
}

/** Pagos a proveedores que no son el costo de un trabajo: en esta categoría se elige el proveedor del catálogo. */
export const CATEGORIA_PROVEEDORES = 'PROVEEDORES'

/** Dinero que salió de una empresa por algo que no es el costo de un trabajo (E10-1). */
export interface Egreso {
  id: number
  empresa: CodigoEmpresa
  fecha: string
  categoria: number
  categoria_nombre: string
  concepto: string
  valor: string
  cuenta: number | null
  cuenta_nombre: string
  proveedor: number | null
  proveedor_nombre: string
  beneficiario: string
  /** El proveedor o, si no hay, el nombre escrito. */
  pagado_a: string
  /** El gasto fijo que paga (E10-2), si es uno. */
  gasto_fijo: number | null
  gasto_fijo_concepto: string
  /** La factura de proveedor que paga (T-56), si es una. */
  factura: number | null
  factura_numero: string
  /** Lo que se le retuvo al proveedor: baja el saldo de la factura, pero no es dinero que salió. */
  retencion: string
  referencia: string
  notas: string
  activo: boolean
  creado_en: string
}

export interface DatosEgreso {
  empresa: CodigoEmpresa | ''
  fecha: string
  categoria: number | null
  concepto: string
  valor: string
  cuenta: number | null
  proveedor: number | null
  beneficiario: string
  gasto_fijo: number | null
  factura?: number | null
  retencion?: string
  referencia: string
  notas: string
}

export interface ResumenEgresos {
  cantidad: number
  total: string
  anulados: number
  por_categoria: { categoria: number; nombre: string; total: string; cantidad: number }[]
}

export const NOMBRE_EMPRESA: Record<CodigoEmpresa, string> = { ZEO: 'ZËO', JB: 'JB' }

/** Un gasto que se repite cada mes, con lo que se espera pagar (E10-2). */
export interface GastoFijo {
  id: number
  empresa: CodigoEmpresa
  categoria: number
  categoria_nombre: string
  concepto: string
  valor: string
  dia_pago: number | null
  notas: string
  activo: boolean
  creado_en: string
}

export interface DatosGastoFijo {
  empresa: CodigoEmpresa | ''
  categoria: number | null
  concepto: string
  valor: string
  dia_pago: number | null
  notas: string
}

export type EstadoGastoFijo = 'PENDIENTE' | 'PARCIAL' | 'PAGADO' | 'SIN_PLAN'

/** Planeado vs pagado de un gasto fijo en el mes. Lo pagado lo suma el servidor con los egresos del mes. */
export interface FilaGastoFijo {
  gasto_fijo: number
  concepto: string
  categoria: number
  categoria_nombre: string
  empresa: CodigoEmpresa
  activo: boolean
  dia_pago: number | null
  fecha_pago: string | null
  plan: number | null
  planeado: string | null
  pagado: string
  pagos: number
  falta: string
  estado: EstadoGastoFijo
  /** No está pagado del todo y su día de pago ya pasó. */
  atrasado: boolean
}

export interface MesGastosFijos {
  periodo: string
  planeado: string
  pagado: string
  falta: string
  filas: FilaGastoFijo[]
  sin_planear: { gasto_fijo: number; concepto: string; valor: string }[]
  sin_asociar: { cantidad: number; total: string }
}

/** Cómo se ve cada estado (color + texto, nunca solo color). */
export function estadoGastoFijo(f: Pick<FilaGastoFijo, 'estado' | 'atrasado'>): {
  etiqueta: string
  tono: 'exito' | 'alerta' | 'peligro' | 'neutro'
} {
  if (f.atrasado) return { etiqueta: f.estado === 'PARCIAL' ? 'Atrasado (pagado en parte)' : 'Atrasado', tono: 'peligro' }
  switch (f.estado) {
    case 'PAGADO':
      return { etiqueta: 'Pagado', tono: 'exito' }
    case 'PARCIAL':
      return { etiqueta: 'Pagado en parte', tono: 'alerta' }
    case 'SIN_PLAN':
      return { etiqueta: 'Pagado sin plan', tono: 'neutro' }
    default:
      return { etiqueta: 'Pendiente', tono: 'neutro' }
  }
}

const MES_LARGO = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** '2026-10' → 'octubre de 2026'. */
export function nombreMes(mes: string): string {
  const d = new Date(`${mes}-01T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? mes : MES_LARGO.format(d)
}

// --- Facturas de proveedores (T-56) -------------------------------------------------------------------------------

export type EstadoFacturaEgreso = 'PAGADO' | 'VENCIDO' | 'POR_VENCER' | 'AL_DIA' | 'ANULADO'

/** Factura de un proveedor por algo que no es de un trabajo: queda por pagar y se paga con egresos. */
export interface FacturaEgreso {
  id: number
  empresa: CodigoEmpresa
  proveedor: number
  proveedor_nombre: string
  categoria: number
  categoria_nombre: string
  numero: string
  cufe: string
  fecha_emision: string
  fecha_vencimiento: string
  subtotal: string
  iva: string
  total: string
  pagado: string
  saldo: string
  estado: EstadoFacturaEgreso
  concepto: string
  notas: string
  activo: boolean
  creado_en: string
}

export function estadoFactura(e: EstadoFacturaEgreso): { etiqueta: string; tono: 'exito' | 'alerta' | 'peligro' | 'neutro' } {
  switch (e) {
    case 'PAGADO':
      return { etiqueta: 'Pagada', tono: 'exito' }
    case 'VENCIDO':
      return { etiqueta: 'Vencida', tono: 'peligro' }
    case 'POR_VENCER':
      return { etiqueta: 'Vence pronto', tono: 'alerta' }
    case 'ANULADO':
      return { etiqueta: 'Anulada', tono: 'neutro' }
    default:
      return { etiqueta: 'Al día', tono: 'neutro' }
  }
}

export const EGRESO = 'EGRESO'
export const COSTO = 'COSTO'

/** A dónde va una factura de compra: gasto de la empresa (por pagar en Egresos) o costo de un trabajo. */
export type DestinoCompra =
  | { tipo: typeof EGRESO; categoria: number | null }
  | { tipo: typeof COSTO; proyecto: number | null; categoria: number | null }

export type EstadoCompra = 'LISTA' | 'ELEGIR' | 'YA_REGISTRADA' | 'BLOQUEADA' | 'ERROR'

export interface PlataformaCompra {
  empresa: CodigoEmpresa | null
  proveedor: { id: number; nombre: string } | null
  /** El proveedor no está: se crea solo al registrar con estos datos. */
  crear_proveedor: { nombre: string; numero_documento: string } | null
  numero: string
  concepto: string
  total: string
  vencimiento: string
  categoria_sugerida: number | null
  categoria_costo_sugerida: number | null
  ya_registrada: { tipo: typeof EGRESO | typeof COSTO; id: number; donde: string } | null
}

export type FilaCompra =
  | { clave: string; archivo: string; estado: 'ERROR'; error: string }
  | {
      clave: string
      archivo: string
      estado: Exclude<EstadoCompra, 'ERROR'>
      error: null
      destino_sugerido: { tipo: typeof EGRESO; categoria: number | null }
      factura: FacturaDian
      plataforma: PlataformaCompra
      bloqueos: string[]
      avisos: string[]
    }

export interface LecturaCompras {
  filas: FilaCompra[]
  ignorados: string[]
  resumen: Record<EstadoCompra, number>
}

export interface ResultadoCompra {
  clave: string
  archivo: string
  numero: string
  tipo?: string
  id: number | null
  estado: 'REGISTRADA' | 'ERROR'
  mensaje: string
}
/** Un destino está completo cuando tiene todo lo que el servidor necesita para registrarlo. */
export function destinoCompleto(d: DestinoCompra | undefined): boolean {
  if (!d || d.categoria === null) return false
  return d.tipo === EGRESO || d.proyecto !== null
}