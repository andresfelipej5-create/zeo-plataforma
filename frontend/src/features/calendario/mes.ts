/** Cálculos de fechas para el calendario mensual. Todo en 'AAAA-MM-DD' local (sin horas ni zonas). */

const dos = (n: number) => String(n).padStart(2, '0')

export const isoFecha = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

/** '2026-09' → {anio: 2026, mes: 9}. Si no es válido, el mes de `hoy`. */
export function leerMes(texto: string | null, hoy: Date = new Date()): { anio: number; mes: number } {
  const coincide = /^(\d{4})-(\d{2})$/.exec(texto ?? '')
  if (coincide) {
    const anio = Number(coincide[1])
    const mes = Number(coincide[2])
    if (mes >= 1 && mes <= 12) return { anio, mes }
  }
  return { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 }
}

export const textoClaveMes = (anio: number, mes: number) => `${anio}-${dos(mes)}`

/** Mes anterior o siguiente ('2026-01' − 1 = '2025-12'). */
export function moverMes(anio: number, mes: number, pasos: number): string {
  const d = new Date(anio, mes - 1 + pasos, 1)
  return textoClaveMes(d.getFullYear(), d.getMonth() + 1)
}

/**
 * Semanas completas (de lunes a domingo) que cubren el mes. Cada día trae su fecha y si es del mes.
 * Así el calendario muestra también los días de los meses vecinos en gris.
 */
export function semanasDelMes(anio: number, mes: number): { fecha: string; dia: number; delMes: boolean }[][] {
  const primero = new Date(anio, mes - 1, 1)
  const ultimo = new Date(anio, mes, 0)
  const desdeLunes = (primero.getDay() + 6) % 7 // 0 = lunes
  const inicio = new Date(anio, mes - 1, 1 - desdeLunes)
  const semanas: { fecha: string; dia: number; delMes: boolean }[][] = []
  const cursor = new Date(inicio)
  while (cursor <= ultimo || semanas.length === 0 || semanas[semanas.length - 1].length < 7) {
    if (!semanas.length || semanas[semanas.length - 1].length === 7) semanas.push([])
    semanas[semanas.length - 1].push({
      fecha: isoFecha(cursor),
      dia: cursor.getDate(),
      delMes: cursor.getMonth() === mes - 1,
    })
    cursor.setDate(cursor.getDate() + 1)
  }
  return semanas
}

export const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
