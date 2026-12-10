import type { ReactNode } from 'react'
import { Icono, type NombreIcono } from './Icono'

interface Props {
  titulo: ReactNode
  /** Qué hacer ahora. */
  descripcion?: ReactNode
  icono?: NombreIcono
  /** Botón del siguiente paso. */
  accion?: ReactNode
  /** Sin borde ni fondo (dentro de una tabla o tarjeta). */
  incrustado?: boolean
}

/** Cuando no hay nada que mostrar: qué pasa y cuál es el siguiente paso (nunca una pantalla en blanco). */
export function EstadoVacio({ titulo, descripcion, icono = 'vacio', accion, incrustado = false }: Props) {
  return (
    <div
      className={`flex flex-col items-center px-6 py-10 text-center motion-safe:animate-aparecer ${
        incrustado ? '' : 'rounded-xl border border-dashed border-borde-fuerte bg-superficie/60'
      }`}
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-hundido text-tinta-suave">
        <Icono nombre={icono} className="size-6" />
      </span>
      <p className="mt-4 font-medium text-tinta">{titulo}</p>
      {descripcion && <p className="mt-1 max-w-sm text-sm text-tinta-suave">{descripcion}</p>}
      {accion && <div className="mt-5">{accion}</div>}
    </div>
  )
}
