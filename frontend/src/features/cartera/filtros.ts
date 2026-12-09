import type { EstadoObligacion, Orden, Rango } from './types'

/** Filtros de cartera. Viven en la URL (se pueden compartir y el botón Atrás los respeta). */
export interface FiltrosCartera {
  periodo: Periodo
  desde: string
  hasta: string
  estado: EstadoObligacion | ''
  rango: Rango | ''
  q: string
  orden: Orden
  /** Cliente (por cobrar) o proveedor (por pagar) elegido en el ranking. */
  tercero: number | null
  terceroNombre: string
  proyecto: number | null
}

export type Periodo = 'todo' | 'mes' | 'trimestre' | 'anio' | 'personalizado'

export const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: 'todo', etiqueta: 'Todo' },
  { valor: 'mes', etiqueta: 'Este mes' },
  { valor: 'trimestre', etiqueta: 'Últimos 3 meses' },
  { valor: 'anio', etiqueta: 'Este año' },
  { valor: 'personalizado', etiqueta: 'Elegir fechas' },
]

const ESTADOS: readonly string[] = ['VENCIDO', 'POR_VENCER', 'AL_DIA', 'SIN_FECHA', 'PAGADO']
const RANGOS: readonly string[] = ['AL_DIA', '1_30', '31_60', '61_90', 'MAS_90']
const ORDENES: readonly string[] = ['valor', 'antiguedad', 'vencimiento']

function numero(texto: string | null): number | null {
  return texto && /^\d+$/.test(texto) ? Number(texto) : null
}

/** Primer y último día del periodo, contando desde `hoy` ('AAAA-MM-DD'). */
export function rangoPeriodo(periodo: Periodo, hoy: string): [string, string] {
  const [a, m] = hoy.split('-').map(Number)
  const dos = (n: number) => String(n).padStart(2, '0')
  if (periodo === 'mes') return [`${a}-${dos(m)}-01`, hoy]
  if (periodo === 'trimestre') {
    const inicio = new Date(Date.UTC(a, m - 3, 1))
    return [`${inicio.getUTCFullYear()}-${dos(inicio.getUTCMonth() + 1)}-01`, hoy]
  }
  if (periodo === 'anio') return [`${a}-01-01`, hoy]
  return ['', '']
}

export function leerFiltros(p: URLSearchParams, hoy: string): FiltrosCartera {
  const periodo = (PERIODOS.find((x) => x.valor === p.get('periodo'))?.valor ?? 'todo') as Periodo
  const [desde, hasta] =
    periodo === 'personalizado' ? [p.get('desde') ?? '', p.get('hasta') ?? ''] : rangoPeriodo(periodo, hoy)
  const estado = p.get('estado') ?? ''
  const rango = p.get('rango') ?? ''
  const orden = p.get('orden') ?? ''
  return {
    periodo,
    desde,
    hasta,
    estado: (ESTADOS.includes(estado) ? estado : '') as EstadoObligacion | '',
    rango: (RANGOS.includes(rango) ? rango : '') as Rango | '',
    q: p.get('q') ?? '',
    orden: (ORDENES.includes(orden) ? orden : 'valor') as Orden,
    tercero: numero(p.get('tercero')),
    terceroNombre: p.get('tercero_nombre') ?? '',
    proyecto: numero(p.get('proyecto')),
  }
}

/** Cambia algunos filtros conservando la vista y el resto. Un valor vacío quita el filtro. */
export function conFiltros(p: URLSearchParams, cambios: Record<string, string | number | null>): URLSearchParams {
  const nuevo = new URLSearchParams(p)
  for (const [clave, valor] of Object.entries(cambios)) {
    if (valor === null || valor === '') nuevo.delete(clave)
    else nuevo.set(clave, String(valor))
  }
  return nuevo
}

/** Cuántos filtros (fuera de la vista y el orden) hay puestos. */
export function filtrosActivos(f: FiltrosCartera): number {
  return [f.periodo !== 'todo', f.estado, f.rango, f.q, f.tercero, f.proyecto].filter(Boolean).length
}
