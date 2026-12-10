import type { ReactNode } from 'react'

export type Tono = 'exito' | 'alerta' | 'peligro' | 'neutro' | 'acento'

const ESTILOS: Record<Tono, string> = {
  exito: 'bg-exito-suave text-exito ring-exito/20',
  alerta: 'bg-alerta-suave text-alerta ring-alerta/20',
  peligro: 'bg-peligro-suave text-peligro ring-peligro/20',
  neutro: 'bg-hundido text-tinta-suave ring-borde-fuerte/60',
  acento: 'bg-acento-suave text-acento ring-acento/20',
}

const PUNTO: Record<Tono, string> = {
  exito: 'bg-exito',
  alerta: 'bg-alerta',
  peligro: 'bg-peligro',
  neutro: 'bg-tinta-tenue',
  acento: 'bg-acento',
}

/** Estado con color + texto (nunca solo color, UX_UI.md §5). El punto refuerza el estado sin depender del color. */
export function Insignia({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${ESTILOS[tono]}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${PUNTO[tono]}`} />
      {children}
    </span>
  )
}
