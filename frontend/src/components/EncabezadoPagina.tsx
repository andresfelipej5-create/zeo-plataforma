import type { ReactNode } from 'react'
import { Ayuda } from './Ayuda'

interface Props {
  titulo: ReactNode
  /** Para qué sirve la página. Va en un ⓘ junto al título (divulgación progresiva, UX_UI.md §7). */
  descripcion?: ReactNode
  /** Botones a la derecha (p. ej. "Nuevo cliente"). La acción principal va de última. */
  acciones?: ReactNode
  /** Datos clave a la vista debajo del título: estado, empresa, fecha… (nunca dentro del ⓘ: hay que verlos sin buscar). */
  resumen?: ReactNode
  /** Enlace de regreso encima del título (ver `EnlaceVolver`). */
  volver?: ReactNode
}

/** Título de la página (con su ⓘ de explicación) y la acción principal arriba a la derecha. */
export function EncabezadoPagina({ titulo, descripcion, resumen, acciones, volver }: Props) {
  // Un nombre largo (cliente + marca de un trabajo) no debe ocupar media pantalla del celular: allí va más pequeño.
  const largo = typeof titulo === 'string' && titulo.length > 32
  return (
    <header className="mb-6 sm:mb-8">
      {volver && <div className="mb-3">{volver}</div>}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1
              className={`font-[650] tracking-[-0.015em] sm:text-[2rem] sm:leading-[1.05] ${
                largo ? 'text-[1.375rem] leading-[1.15]' : 'text-[1.75rem] leading-[1.05]'
              }`}
            >
              {titulo}
            </h1>
            {descripcion && (
              <Ayuda
                sobre={typeof titulo === 'string' ? titulo : 'esta página'}
                titulo={typeof titulo === 'string' ? titulo : undefined}
              >
                {descripcion}
              </Ayuda>
            )}
          </div>
          {resumen && <div className="mt-2.5 text-[0.9375rem] text-tinta-suave">{resumen}</div>}
        </div>
        {/* Celular: las acciones ocupan el ancho (fáciles de tocar con el pulgar); desde tableta, a la derecha. */}
        {acciones && (
          <div className="flex w-full flex-wrap items-center gap-3 *:grow sm:w-auto sm:*:grow-0">{acciones}</div>
        )}
      </div>
    </header>
  )
}
