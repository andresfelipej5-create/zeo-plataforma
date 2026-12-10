import type { NombreIcono } from './Icono'
import type { Tono } from './Insignia'

/** Icono que acompaña a cada tono en avisos y notificaciones (el estado nunca va solo con color). */
export const ICONO_TONO: Record<Tono, NombreIcono> = {
  exito: 'exito',
  alerta: 'alerta',
  peligro: 'peligro',
  neutro: 'info',
  acento: 'info',
}
