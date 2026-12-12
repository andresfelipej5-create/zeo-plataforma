/**
 * Filtro de periodo del control tributario. Solo cambia lo que se MUESTRA (sumas y gráficos): la periodicidad legal de
 * cada impuesto (IVA bimestral o cuatrimestral, retención mensual…) la fija el perfil y no cambia con el filtro.
 */

export type PresetPeriodo =
  | 'este_mes'
  | 'mes_anterior'
  | 'ultimos_3'
  | 'ultimos_6'
  | 'anio'
  | 'anio_anterior'
  | 'bimestre'
  | 'cuatrimestre'
  | 'rango'

export const OPCIONES_PERIODO: { valor: PresetPeriodo; etiqueta: string }[] = [
  { valor: 'este_mes', etiqueta: 'Este mes' },
  { valor: 'mes_anterior', etiqueta: 'Mes anterior' },
  { valor: 'ultimos_3', etiqueta: 'Últimos 3 meses' },
  { valor: 'ultimos_6', etiqueta: 'Últimos 6 meses' },
  { valor: 'anio', etiqueta: 'Año actual' },
  { valor: 'anio_anterior', etiqueta: 'Año anterior' },
  { valor: 'bimestre', etiqueta: 'Bimestre actual' },
  { valor: 'cuatrimestre', etiqueta: 'Cuatrimestre actual' },
  { valor: 'rango', etiqueta: 'Rango personalizado' },
]

export interface Rango {
  desde: string
  hasta: string
}

export interface FiltroPeriodo extends Rango {
  preset: PresetPeriodo
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/** Fecha local como AAAA-MM-DD (sin pasar por UTC, que en Colombia corre el día después de las 7 p. m.). */
export function isoLocal(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${dia}`
}

function finDeMes(anio: number, mes0: number): Date {
  return new Date(anio, mes0 + 1, 0)
}

/** Rango de fechas de un preset, contado desde `hoy`. Los periodos en curso terminan hoy. */
export function rangoDe(preset: Exclude<PresetPeriodo, 'rango'>, hoy: Date): Rango {
  const a = hoy.getFullYear()
  const m = hoy.getMonth()
  const hasta = isoLocal(hoy)
  switch (preset) {
    case 'este_mes':
      return { desde: isoLocal(new Date(a, m, 1)), hasta }
    case 'mes_anterior':
      return { desde: isoLocal(new Date(a, m - 1, 1)), hasta: isoLocal(finDeMes(a, m - 1)) }
    case 'ultimos_3':
      return { desde: isoLocal(new Date(a, m - 2, 1)), hasta }
    case 'ultimos_6':
      return { desde: isoLocal(new Date(a, m - 5, 1)), hasta }
    case 'anio':
      return { desde: `${a}-01-01`, hasta }
    case 'anio_anterior':
      return { desde: `${a - 1}-01-01`, hasta: `${a - 1}-12-31` }
    case 'bimestre': {
      const inicio = m - (m % 2)
      return { desde: isoLocal(new Date(a, inicio, 1)), hasta }
    }
    case 'cuatrimestre': {
      const inicio = m - (m % 4)
      return { desde: isoLocal(new Date(a, inicio, 1)), hasta }
    }
  }
}

/** Lee el filtro de la URL (`periodo`, `desde`, `hasta`). Sin nada, «Este mes». */
export function leerPeriodo(p: URLSearchParams, hoy: Date): FiltroPeriodo {
  const preset = p.get('periodo') as PresetPeriodo | null
  if (preset === 'rango') {
    const desde = p.get('desde') ?? ''
    const hasta = p.get('hasta') ?? ''
    if (FECHA.test(desde) && FECHA.test(hasta) && desde <= hasta) return { preset, desde, hasta }
    return { preset, ...rangoDe('este_mes', hoy) }
  }
  const valido = OPCIONES_PERIODO.some((o) => o.valor === preset) ? (preset as Exclude<PresetPeriodo, 'rango'>) : null
  const elegido = valido ?? 'este_mes'
  return { preset: elegido, ...rangoDe(elegido, hoy) }
}

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «1 ene – 11 dic 2026», para decir con palabras qué rango se está viendo. */
export function textoRango({ desde, hasta }: Rango): string {
  const [a1, m1, d1] = desde.split('-').map(Number)
  const [a2, m2, d2] = hasta.split('-').map(Number)
  const ini = `${d1} ${MESES_CORTOS[m1 - 1]}${a1 !== a2 ? ` ${a1}` : ''}`
  return `${ini} – ${d2} ${MESES_CORTOS[m2 - 1]} ${a2}`
}
