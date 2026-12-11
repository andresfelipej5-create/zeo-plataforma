import { festivosEntre } from '../../lib/festivos'
import { formatoFecha } from '../../lib/formato'

/** Días que se van a agendar: del … al …, horas opcionales, qué se hace y dónde. */
export interface Dias {
  desde: string
  hasta: string
  /** 'HH:MM' o ''. */
  hora_inicio: string
  hora_fin: string
  descripcion: string
  lugar: string
}

export const diasVacios = (fecha: string): Dias => ({
  desde: fecha,
  hasta: fecha,
  hora_inicio: '',
  hora_fin: '',
  descripcion: '',
  lugar: '',
})

/** Cuántos días hay del `desde` al `hasta`, incluidos (0 si faltan o están al revés). */
export function contarDias(desde: string, hasta: string): number {
  if (!desde || !hasta) return 0
  const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000 + 1
  return dias > 0 ? dias : 0
}

/** Frase de confirmación: "Se agendará el 15 sept 2026." / "Se agendarán 3 días: del … al …". */
export function fraseDias(d: Dias): string {
  const n = contarDias(d.desde, d.hasta || d.desde)
  if (!n) return 'El último día no puede ser antes del primero.'
  return n === 1
    ? `Se agendará el ${formatoFecha(d.desde)}.`
    : `Se agendarán ${n} días: del ${formatoFecha(d.desde)} al ${formatoFecha(d.hasta)}.`
}

/**
 * Aviso si entre los días elegidos hay festivos de Colombia (T-62). No impide agendar: solo avisa.
 * null si no hay festivos o las fechas no son válidas.
 */
export function avisoFestivos(desde: string, hasta: string): string | null {
  if (!contarDias(desde, hasta || desde)) return null
  const festivos = [...festivosEntre(desde, hasta || desde)]
  if (!festivos.length) return null
  const texto = festivos.map(([fecha, nombre]) => `el ${formatoFecha(fecha)} (${nombre})`)
  return festivos.length === 1
    ? `Ojo: ${texto[0]} es festivo.`
    : `Ojo: hay ${festivos.length} festivos en esos días: ${texto.join(', ')}.`
}

/** Cuerpo para la API (`agendar`). */
export const cuerpoDias = (d: Dias) => ({
  desde: d.desde,
  hasta: d.hasta || d.desde,
  descripcion: d.descripcion,
  lugar: d.lugar.trim(),
  hora_inicio: d.hora_inicio || null,
  hora_fin: d.hora_fin || null,
})
