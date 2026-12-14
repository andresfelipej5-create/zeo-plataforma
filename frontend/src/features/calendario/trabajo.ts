import type { DiaAgendado, EstadoProyecto } from '../proyectos/types'

/** Color de cada trabajo según el estado de su proyecto (T-62). Siempre con el nombre del estado al lado. */
export const ESTILO_ESTADO: Record<EstadoProyecto, { etiqueta: string; caja: string; muestra: string }> = {
  PROGRAMADO: { etiqueta: 'Programado', caja: 'border-l-marca bg-hundido', muestra: 'bg-marca' },
  EN_CURSO: { etiqueta: 'En curso', caja: 'border-l-alerta bg-alerta-suave', muestra: 'bg-alerta' },
  REALIZADO: { etiqueta: 'Realizado', caja: 'border-l-exito bg-exito-suave', muestra: 'bg-exito' },
  CANCELADO: {
    etiqueta: 'Cancelado',
    caja: 'border-l-borde-fuerte bg-sutil text-tinta-suave line-through',
    muestra: 'bg-borde-fuerte',
  },
}

export const estadoDe = (d: DiaAgendado): EstadoProyecto => d.proyecto_estado ?? 'PROGRAMADO'
export const tituloTrabajo = (d: DiaAgendado) => [d.proyecto_cliente, d.proyecto_referencia].filter(Boolean).join(' · ')
export const hhmm = (h: string | null) => (h ? h.slice(0, 5) : '')
export const textoHora = (d: DiaAgendado) =>
  d.hora_inicio ? (d.hora_fin ? `${hhmm(d.hora_inicio)} – ${hhmm(d.hora_fin)}` : hhmm(d.hora_inicio)) : 'Sin hora'
