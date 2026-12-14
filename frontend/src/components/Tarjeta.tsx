import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from './Icono'
import type { Tono } from './Insignia'

const ICONO_FONDO: Record<Tono, string> = {
  exito: 'bg-exito-suave text-exito',
  alerta: 'bg-alerta-suave text-alerta',
  peligro: 'bg-peligro-suave text-peligro',
  neutro: 'bg-hundido text-tinta-suave',
  acento: 'bg-hundido text-tinta',
}

const ICONO_POR_TONO: Record<Tono, NombreIcono> = {
  exito: 'exito',
  alerta: 'reloj',
  peligro: 'peligro',
  // No «info»: el ⓘ queda solo para las ayudas que se pueden tocar (UX_UI.md §7).
  neutro: 'costos',
  acento: 'cartera',
}

/** Solo los estados llevan icono: así el color y el icono significan «mire esto» (T-61, blanco y negro). */
const TONOS_CON_ICONO: Tono[] = ['exito', 'alerta', 'peligro']

interface Props {
  titulo: string
  valor: ReactNode
  detalle?: ReactNode
  tono?: Tono
  /** Icono propio para un estado; si no, el del tono. Los tonos neutro y acento no llevan icono. */
  icono?: NombreIcono
}

/** Indicador del tablero: etiqueta, cifra grande (angosta) y su explicación (UX_UI.md §4). */
export function Tarjeta({ titulo, valor, detalle, tono = 'neutro', icono }: Props) {
  const conIcono = TONOS_CON_ICONO.includes(tono)
  return (
    <section
      aria-label={titulo}
      className="min-w-0 rounded-xl border border-borde bg-superficie p-4 motion-safe:animate-aparecer sm:p-5"
    >
      <div className="flex min-h-6 items-start justify-between gap-2 sm:min-h-8 sm:gap-3">
        <h3 className="text-sm font-medium text-tinta-suave">{titulo}</h3>
        {conIcono && (
          <span className={`flex size-6 shrink-0 items-center sm:size-8 justify-center rounded-lg ${ICONO_FONDO[tono]}`}>
            <Icono nombre={icono ?? ICONO_POR_TONO[tono]} className="size-3.5 sm:size-4" />
          </span>
        )}
      </div>
      <p className="mt-1 font-display text-2xl leading-none break-words sm:text-[2.125rem] font-semibold tracking-[-0.02em] tabular-nums font-stretch-condensed">
        {valor}
      </p>
      {detalle && <p className="mt-2 text-[0.8125rem] text-tinta-suave sm:text-sm">{detalle}</p>}
    </section>
  )
}
