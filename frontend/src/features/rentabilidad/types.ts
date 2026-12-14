import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type { EstadoProyecto } from '../proyectos/types'

/** Permisos que pide la API de rentabilidad (proyectos y sus costos). */
export const VER_RENTABILIDAD = ['proyectos.view_proyecto', 'costos.view_costoproyecto']

export type Orden = 'margen' | 'porcentaje' | 'valor' | 'costos' | 'mes'

export interface FilaRentabilidad {
  id: number
  empresa: CodigoEmpresa
  cliente: number
  cliente_nombre: string
  referencia: string
  descripcion: string
  anio: number
  mes: number
  estado: EstadoProyecto
  /** Solo los realizados tienen sus costos completos. */
  completo: boolean
  valor: string
  costos: string
  margen: string
  /** % del margen sobre el valor; null si el trabajo no tiene valor. */
  porcentaje: string | null
  sin_costos: boolean
}

export interface TotalRentabilidad {
  cantidad: number
  valor: string
  costos: string
  margen: string
  porcentaje: string | null
  con_perdida: number
  sin_costos: number
  incompletos: number
}

export interface GrupoRentabilidad extends TotalRentabilidad {
  clave: string | number
  nombre: string
}

export interface ConceptoCosto {
  clave: number
  nombre: string
  costos: string
}

export interface Rentabilidad {
  totales: TotalRentabilidad
  por_mes: GrupoRentabilidad[]
  por_cliente: GrupoRentabilidad[]
  por_empresa: GrupoRentabilidad[]
  por_concepto: ConceptoCosto[]
  proyectos: FilaRentabilidad[]
}

export interface RentabilidadProyecto extends FilaRentabilidad {
  por_concepto: ConceptoCosto[]
  cancelado: boolean
}

export interface FiltrosRentabilidad {
  anio: number | null
  mes: number | null
  cliente: number | null
  clienteNombre: string
  estado: EstadoProyecto | ''
  q: string
  orden: Orden
}

/** Texto del porcentaje: «35 %» (o «—» si no hay valor). */
export function textoPorcentaje(p: string | null): string {
  if (p === null) return '—'
  return `${Number(p).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`
}

/** Tono del margen: pérdida en rojo, poco margen en alerta. El umbral es solo visual. */
export function tonoMargen(margen: string, porcentaje: string | null): 'peligro' | 'alerta' | 'exito' {
  if (Number(margen) < 0) return 'peligro'
  if (porcentaje !== null && Number(porcentaje) < UMBRAL_MARGEN_BAJO) return 'alerta'
  return 'exito'
}

/** Debajo de este % el margen se marca como bajo (solo color en pantalla; no cambia ningún cálculo). */
export const UMBRAL_MARGEN_BAJO = 20
