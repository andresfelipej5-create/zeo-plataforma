/**
 * Lo que la plataforma "le dice" a la persona: saludo y resumen del día en frases sencillas.
 * Funciones puras (sin React) para poder probarlas y para leerlas en voz alta (voz.ts).
 */
import type { Agenda } from '../proyectos/api'
import type { DiaAgendado } from '../proyectos/types'

export function saludo(hora: number, nombre: string): string {
  const parte = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches'
  return nombre ? `${parte}, ${nombre}` : parte
}

const FECHA_LARGA = new Intl.DateTimeFormat('es-CO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** '2026-12-07' → 'lunes, 7 de diciembre' (sin coma: 'lunes 7 de diciembre'). */
export function fechaLarga(iso: string): string {
  return FECHA_LARGA.format(new Date(`${iso}T00:00:00Z`)).replace(',', '')
}

/** '2026-12-07' + 1 → '2026-12-08'. */
export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** '08:00:00' → '8:00 a. m.'; '14:30:00' → '2:30 p. m.' */
export function horaHablada(hora: string): string {
  const [h, m] = hora.split(':').map(Number)
  const sufijo = h < 12 ? 'a. m.' : 'p. m.'
  const doce = h % 12 === 0 ? 12 : h % 12
  return `${doce}:${String(m).padStart(2, '0')} ${sufijo}`
}

/** "RIO · MARCA" */
export const nombreTrabajo = (d: DiaAgendado) =>
  [d.proyecto_cliente, d.proyecto_referencia].filter(Boolean).join(' · ')

/** "RIO · MARCA, rodaje, a las 8:00 a. m." */
export function describirDia(d: DiaAgendado): string {
  const partes = [nombreTrabajo(d)]
  const que = d.descripcion || d.proyecto_descripcion
  if (que) partes.push(que.toLowerCase())
  if (d.hora_inicio) partes.push(`a las ${horaHablada(d.hora_inicio)}`)
  return partes.join(', ')
}

const trabajos = (n: number) => (n === 1 ? '1 trabajo' : `${n} trabajos`)
/** Termina la frase con punto sin repetirlo ("a. m." ya trae el suyo). */
const conPunto = (texto: string) => (texto.endsWith('.') ? texto : `${texto}.`)

export interface ResumenDia {
  hoy: DiaAgendado[]
  manana: DiaAgendado[]
  proximos: DiaAgendado[]
  /** Frases para mostrar y leer en voz alta, en orden. */
  frases: string[]
}

/** Arma el resumen: qué hay hoy, mañana, en los próximos días y qué falta por agendar. */
export function resumirAgenda(agenda: Agenda): ResumenDia {
  const manana = sumarDias(agenda.hoy, 1)
  const hoy = agenda.dias.filter((d) => d.fecha === agenda.hoy)
  const deManana = agenda.dias.filter((d) => d.fecha === manana)
  const proximos = agenda.dias.filter((d) => d.fecha > manana)
  const frases: string[] = []

  if (hoy.length) {
    frases.push(conPunto(`Hoy tienes ${trabajos(hoy.length)}: ${hoy.map(describirDia).join('; ')}`))
  } else {
    frases.push('Hoy no tienes trabajos agendados.')
  }
  if (deManana.length) {
    frases.push(`Mañana tienes ${trabajos(deManana.length)}: ${deManana.map(nombreTrabajo).join('; ')}.`)
  } else {
    frases.push('Mañana no hay trabajos agendados.')
  }
  if (proximos.length) {
    frases.push(`En los próximos días hay ${trabajos(proximos.length)} más en el calendario.`)
  }
  if (agenda.sin_agendar) {
    frases.push(
      agenda.sin_agendar === 1
        ? 'Hay 1 proyecto que todavía no tiene día en el calendario: agéndalo para no olvidarlo.'
        : `Hay ${agenda.sin_agendar} proyectos que todavía no tienen día en el calendario: agéndalos para no olvidarlos.`,
    )
  }
  return { hoy, manana: deManana, proximos, frases }
}

/** Texto completo para leer en voz alta. */
export function textoParaEscuchar(nombre: string, hora: number, agenda: Agenda): string {
  const { frases } = resumirAgenda(agenda)
  return [`${saludo(hora, nombre)}.`, `Hoy es ${fechaLarga(agenda.hoy)}.`, ...frases].join(' ')
}
