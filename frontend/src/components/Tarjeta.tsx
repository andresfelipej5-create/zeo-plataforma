import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from './Icono'
import type { Tono } from './Insignia'

const ICONO_FONDO: Record<Tono, string> = {
  exito: 'bg-exito-suave text-exito',
  alerta: 'bg-alerta-suave text-alerta',
  peligro: 'bg-peligro-suave text-peligro',
  neutro: 'bg-hundido text-tinta-suave',
  acento: 'bg-acento-suave text-acento',
}

const ICONO_POR_TONO: Record<Tono, NombreIcono> = {
  exito: 'exito',
  alerta: 'reloj',
  peligro: 'peligro',
  neutro: 'info',
  acento: 'cartera',
}

interface Props {
  titulo: string
  valor: ReactNode
  detalle?: ReactNode
  tono?: Tono
  /** Icono propio; si no, el del tono. */
  icono?: NombreIcono
}

/** Indicador del tablero: etiqueta, cifra grande y su explicación (UX_UI.md §4). */
export function Tarjeta({ titulo, valor, detalle, tono = 'neutro', icono }: Props) {
  return (
    <section
      aria-label={titulo}
      className="rounded-xl border border-borde bg-superficie p-5 shadow-tarjeta transition-shadow duration-200 hover:shadow-elevada motion-safe:animate-aparecer"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-medium text-tinta-suave">{titulo}</h3>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${ICONO_FONDO[tono]}`}>
          <Icono nombre={icono ?? ICONO_POR_TONO[tono]} className="size-4" />
        </span>
      </div>
      <p className="mt-1 font-display text-[1.75rem] leading-tight font-semibold tracking-tight tabular-nums">{valor}</p>
      {detalle && <p className="mt-1.5 text-sm text-tinta-suave">{detalle}</p>}
    </section>
  )
}
