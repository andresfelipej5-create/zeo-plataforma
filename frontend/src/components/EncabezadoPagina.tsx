import type { ReactNode } from 'react'

interface Props {
  titulo: ReactNode
  descripcion?: ReactNode
  /** Botones a la derecha (p. ej. "Nuevo cliente"). La acción principal va de última. */
  acciones?: ReactNode
  /** Enlace de regreso encima del título (ver `EnlaceVolver`). */
  volver?: ReactNode
}

/** Título de la página con su explicación y la acción principal arriba a la derecha. */
export function EncabezadoPagina({ titulo, descripcion, acciones, volver }: Props) {
  return (
    <header className="mb-6 sm:mb-8">
      {volver && <div className="mb-3">{volver}</div>}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{titulo}</h1>
          {descripcion && <p className="mt-1.5 max-w-3xl text-tinta-suave">{descripcion}</p>}
        </div>
        {acciones && <div className="flex flex-wrap items-center gap-3">{acciones}</div>}
      </div>
    </header>
  )
}
