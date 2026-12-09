/** Fecha de hoy del computador como 'AAAA-MM-DD' (para proponer la fecha de un pago; la persona la puede cambiar). */
export function hoyLocal(): string {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/** '2026-09' → primer y último día del mes: ['2026-09-01', '2026-09-30']. */
export function rangoMes(mes: string): [string, string] {
  const [anio, m] = mes.split('-').map(Number)
  const ultimo = new Date(Date.UTC(anio, m, 0)).getUTCDate()
  return [`${mes}-01`, `${mes}-${String(ultimo).padStart(2, '0')}`]
}
