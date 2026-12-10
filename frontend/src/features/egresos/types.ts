import type { CodigoEmpresa } from '../empresa/EmpresaContext'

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
