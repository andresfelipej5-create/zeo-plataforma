/** Períodos rápidos para filtrar el historial de cotizaciones por fecha. */

export type Periodo = 'todo' | 'este-mes' | 'mes-pasado' | 'ultimos-3-meses' | 'este-anio' | 'anio-pasado' | 'rango'

export const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: 'todo', etiqueta: 'Todas las fechas' },
  { valor: 'este-mes', etiqueta: 'Este mes' },
  { valor: 'mes-pasado', etiqueta: 'Mes pasado' },
  { valor: 'ultimos-3-meses', etiqueta: 'Últimos 3 meses' },
  { valor: 'este-anio', etiqueta: 'Este año' },
  { valor: 'anio-pasado', etiqueta: 'Año pasado' },
  { valor: 'rango', etiqueta: 'Elegir fechas…' },
]

export function esPeriodo(valor: string | null): valor is Periodo {
  return PERIODOS.some((p) => p.valor === valor)
}

const dos = (n: number) => String(n).padStart(2, '0')
const iso = (anio: number, mes: number, dia: number) => `${anio}-${dos(mes)}-${dos(dia)}`
/** Último día del mes (mes de 1 a 12). */
const ultimoDia = (anio: number, mes: number) => new Date(anio, mes, 0).getDate()

/** Fechas 'AAAA-MM-DD' (incluidas) de un período, contado desde `hoy`. 'todo' y 'rango' no fijan fechas. */
export function rangoPeriodo(periodo: Periodo, hoy: Date = new Date()): { desde?: string; hasta?: string } {
  const anio = hoy.getFullYear()
  const mes = hoy.getMonth() + 1
  switch (periodo) {
    case 'este-mes':
      return { desde: iso(anio, mes, 1), hasta: iso(anio, mes, ultimoDia(anio, mes)) }
    case 'mes-pasado': {
      const [a, m] = mes === 1 ? [anio - 1, 12] : [anio, mes - 1]
      return { desde: iso(a, m, 1), hasta: iso(a, m, ultimoDia(a, m)) }
    }
    case 'ultimos-3-meses': {
      const inicio = new Date(anio, mes - 3, 1)
      return {
        desde: iso(inicio.getFullYear(), inicio.getMonth() + 1, 1),
        hasta: iso(anio, mes, ultimoDia(anio, mes)),
      }
    }
    case 'este-anio':
      return { desde: iso(anio, 1, 1), hasta: iso(anio, 12, 31) }
    case 'anio-pasado':
      return { desde: iso(anio - 1, 1, 1), hasta: iso(anio - 1, 12, 31) }
    default:
      return {}
  }
}
