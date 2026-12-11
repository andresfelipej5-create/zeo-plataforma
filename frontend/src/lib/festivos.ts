/**
 * Festivos de Colombia calculados por código para cualquier año (T-62), sin listas fijas.
 *
 * - Fijos: 1 ene, 1 may, 20 jul, 7 ago, 8 dic, 25 dic.
 * - Ley Emiliani (Ley 51 de 1983): si no caen en lunes, pasan al lunes siguiente: Reyes (6 ene), San José (19 mar),
 *   San Pedro y San Pablo (29 jun), Asunción (15 ago), Día de la Raza (12 oct), Todos los Santos (1 nov) e
 *   Independencia de Cartagena (11 nov).
 * - Según la Pascua: Jueves y Viernes Santo; Ascensión (+39 días), Corpus Christi (+60) y Sagrado Corazón (+68),
 *   estos tres también pasan al lunes siguiente.
 *
 * Las fechas son texto ISO «AAAA-MM-DD» y se calculan en UTC, para que la zona horaria no mueva el día.
 */

export interface Festivo {
  /** «AAAA-MM-DD». */
  fecha: string
  nombre: string
}

const DIA_MS = 86_400_000

const utc = (anio: number, mes: number, dia: number) => new Date(Date.UTC(anio, mes - 1, dia))
const sumarDias = (fecha: Date, dias: number) => new Date(fecha.getTime() + dias * DIA_MS)
const iso = (fecha: Date) => fecha.toISOString().slice(0, 10)

/** Lunes siguiente (o el mismo día si ya es lunes). */
function alLunes(fecha: Date): Date {
  const dia = fecha.getUTCDay() // 0 = domingo, 1 = lunes
  return dia === 1 ? fecha : sumarDias(fecha, (8 - dia) % 7)
}

/** Domingo de Pascua (algoritmo gregoriano anónimo de Meeus/Jones/Butcher). */
export function domingoDePascua(anio: number): Date {
  const a = anio % 19
  const b = Math.floor(anio / 100)
  const c = anio % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31)
  const dia = ((h + l - 7 * m + 114) % 31) + 1
  return utc(anio, mes, dia)
}

const cache = new Map<number, Festivo[]>()

/** Los festivos del año, en orden de fecha. Dos festivos pueden caer el mismo día (p. ej. 30 de junio de 2025). */
export function festivosDelAnio(anio: number): Festivo[] {
  const guardado = cache.get(anio)
  if (guardado) return guardado
  const pascua = domingoDePascua(anio)
  const lista: [Date, string][] = [
    [utc(anio, 1, 1), 'Año Nuevo'],
    [alLunes(utc(anio, 1, 6)), 'Día de los Reyes Magos'],
    [alLunes(utc(anio, 3, 19)), 'Día de San José'],
    [sumarDias(pascua, -3), 'Jueves Santo'],
    [sumarDias(pascua, -2), 'Viernes Santo'],
    [utc(anio, 5, 1), 'Día del Trabajo'],
    [alLunes(sumarDias(pascua, 39)), 'Ascensión del Señor'],
    [alLunes(sumarDias(pascua, 60)), 'Corpus Christi'],
    [alLunes(sumarDias(pascua, 68)), 'Sagrado Corazón de Jesús'],
    [alLunes(utc(anio, 6, 29)), 'San Pedro y San Pablo'],
    [utc(anio, 7, 20), 'Día de la Independencia'],
    [utc(anio, 8, 7), 'Batalla de Boyacá'],
    [alLunes(utc(anio, 8, 15)), 'Asunción de la Virgen'],
    [alLunes(utc(anio, 10, 12)), 'Día de la Raza'],
    [alLunes(utc(anio, 11, 1)), 'Todos los Santos'],
    [alLunes(utc(anio, 11, 11)), 'Independencia de Cartagena'],
    [utc(anio, 12, 8), 'Inmaculada Concepción'],
    [utc(anio, 12, 25), 'Navidad'],
  ]
  const festivos = lista
    .map(([fecha, nombre]) => ({ fecha: iso(fecha), nombre }))
    .sort((x, y) => x.fecha.localeCompare(y.fecha))
  cache.set(anio, festivos)
  return festivos
}

/** Nombre del festivo de esa fecha («AAAA-MM-DD»), o null si es día hábil. Si coinciden dos, van unidos con «y». */
export function nombreFestivo(fecha: string): string | null {
  const anio = Number(fecha.slice(0, 4))
  if (!anio) return null
  const nombres = festivosDelAnio(anio)
    .filter((f) => f.fecha === fecha)
    .map((f) => f.nombre)
  return nombres.length ? nombres.join(' y ') : null
}

/** Festivos entre dos fechas (incluidas), como mapa fecha → nombre. Sirve para pintar un mes o una semana. */
export function festivosEntre(desde: string, hasta: string): Map<string, string> {
  const mapa = new Map<string, string>()
  for (let anio = Number(desde.slice(0, 4)); anio <= Number(hasta.slice(0, 4)); anio++) {
    for (const f of festivosDelAnio(anio)) {
      if (f.fecha >= desde && f.fecha <= hasta) {
        mapa.set(f.fecha, mapa.has(f.fecha) ? `${mapa.get(f.fecha)} y ${f.nombre}` : f.nombre)
      }
    }
  }
  return mapa
}
