/** Formatos colombianos. Usar siempre estas funciones para mostrar dinero y fechas. */

const pesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 0,
})

/** La API envía los montos como texto ("1234567.00") para no perder precisión. */
export function formatoPesos(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '—'
  const numero = typeof valor === 'number' ? valor : Number(valor)
  return Number.isFinite(numero) ? pesos.format(numero) : '—'
}

/** Para ejes y etiquetas de gráficos: "$1,2 M", "$350 mil", "$900". */
export function formatoPesosCorto(valor: number): string {
  const signo = valor < 0 ? '-' : ''
  const n = Math.abs(valor)
  if (n >= 1_000_000_000) return `${signo}$${(n / 1_000_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} mil M`
  if (n >= 1_000_000) return `${signo}$${(n / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`
  if (n >= 1_000) return `${signo}$${Math.round(n / 1_000).toLocaleString('es-CO')} mil`
  return `${signo}$${Math.round(n)}`
}

const mesCorto = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' })

/** '2026-09-01' → 'sept' (para el eje de los meses). */
export function formatoMesCorto(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? '' : mesCorto.format(d).replace('.', '')
}

const fecha = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Recibe 'AAAA-MM-DD' (formato de la API). */
export function formatoFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? '—' : fecha.format(d)
}
