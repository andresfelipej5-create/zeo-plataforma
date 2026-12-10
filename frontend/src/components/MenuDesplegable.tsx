import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

interface Props {
  /** Contenido del botón que abre el menú. */
  boton: ReactNode
  etiqueta: string
  children: (cerrar: () => void) => ReactNode
  alinear?: 'izquierda' | 'derecha'
  claseBoton?: string
}

/** Menú pequeño que se abre bajo un botón (cuenta del usuario). Se cierra al tocar afuera o con Escape. */
export function MenuDesplegable({ boton, etiqueta, children, alinear = 'derecha', claseBoton = '' }: Props) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  const disparador = useRef<HTMLButtonElement>(null)
  const id = useId()

  useEffect(() => {
    if (!abierto) return
    const afuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const tecla = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false)
        disparador.current?.focus()
      }
    }
    document.addEventListener('mousedown', afuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('mousedown', afuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [abierto])

  return (
    <div ref={caja} className="relative">
      <button
        ref={disparador}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => setAbierto((a) => !a)}
        className={claseBoton}
      >
        {boton}
      </button>
      {abierto && (
        <div
          id={id}
          role="menu"
          className={`absolute top-full z-30 mt-2 min-w-56 origin-top-right rounded-xl border border-borde bg-superficie p-1.5 shadow-flotante motion-safe:animate-escalar ${
            alinear === 'derecha' ? 'right-0' : 'left-0'
          }`}
        >
          {children(() => setAbierto(false))}
        </div>
      )}
    </div>
  )
}
