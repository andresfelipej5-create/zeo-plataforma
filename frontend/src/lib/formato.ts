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

const fecha = new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** Recibe 'AAAA-MM-DD' (formato de la API). */
export function formatoFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00Z`)
  return Number.isNaN(d.getTime()) ? '—' : fecha.format(d)
}
