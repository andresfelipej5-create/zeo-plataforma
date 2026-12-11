import type { EstadoProyecto } from '../proyectos/types'
import type { FiltrosRentabilidad, Orden } from './types'

/** Valor del parámetro `anio` en la URL para ver todos los años (sin él, se ve el año actual). */
export const TODOS_LOS_ANIOS = 'todos'

const ESTADOS: readonly string[] = ['PROGRAMADO', 'EN_CURSO', 'REALIZADO']
const ORDENES: readonly string[] = ['margen', 'porcentaje', 'valor', 'costos', 'mes']

function numero(texto: string | null): number | null {
  return texto && /^\d+$/.test(texto) ? Number(texto) : null
}

/** Lee los filtros de la URL. Sin año elegido se ve el año actual. */
export function leerFiltros(p: URLSearchParams, anioActual: number): FiltrosRentabilidad {
  const anio = p.get('anio')
  const mes = numero(p.get('mes'))
  const estado = p.get('estado') ?? ''
  const orden = p.get('orden') ?? ''
  return {
    anio: anio === TODOS_LOS_ANIOS ? null : (numero(anio) ?? anioActual),
    mes: mes && mes >= 1 && mes <= 12 ? mes : null,
    cliente: numero(p.get('cliente')),
    clienteNombre: p.get('cliente_nombre') ?? '',
    estado: ESTADOS.includes(estado) ? (estado as EstadoProyecto) : '',
    q: p.get('q') ?? '',
    orden: ORDENES.includes(orden) ? (orden as Orden) : 'margen',
  }
}

/** Cuántos filtros hay puestos además del año. */
export function filtrosActivos(f: FiltrosRentabilidad): number {
  return [f.mes, f.cliente, f.estado, f.q].filter(Boolean).length
}
