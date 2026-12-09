import type { ReactNode } from 'react'
import { Icono } from './Icono'
import type { Tono } from './Insignia'
import { ICONO_TONO } from './tonos'

const ESTILOS: Record<Tono, string> = {
  exito: 'border-exito/25 bg-exito-suave text-exito',
  alerta: 'border-alerta/25 bg-alerta-suave text-alerta',
  peligro: 'border-peligro/25 bg-peligro-suave text-peligro',
  neutro: 'border-borde bg-sutil text-tinta-suave',
  acento: 'border-acento/20 bg-acento-suave text-acento',
}

interface Props {
  tono?: Tono
  /** Frase corta en negrita antes del mensaje. */
  titulo?: string
  children: ReactNode
}

/** Mensaje en un recuadro con icono de estado (errores generales del formulario, advertencias, explicaciones). */
export function Aviso({ tono = 'neutro', titulo, children }: Props) {
  return (
    <div
      role={tono === 'peligro' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-xl border px-4 py-3 motion-safe:animate-aparecer ${ESTILOS[tono]}`}
    >
      <Icono nombre={ICONO_TONO[tono]} className="mt-0.5 size-5" />
      <div className="min-w-0 flex-1 [&_a]:font-medium [&_a]:underline">
        {titulo && <p className="font-semibold">{titulo}</p>}
        <div className={titulo ? 'text-tinta' : undefined}>{children}</div>
      </div>
    </div>
  )
}
