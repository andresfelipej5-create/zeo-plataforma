import { useId, useRef, type ReactNode } from 'react'
import { Icono } from './Icono'
import { useCapaModal } from './useCapaModal'

interface Props {
  abierto: boolean
  titulo: string
  /** Frase corta bajo el título: qué se hace aquí. */
  subtitulo?: ReactNode
  onCerrar: () => void
  children: ReactNode
  /** Botones fijos abajo (siempre visibles aunque el contenido sea largo). */
  pie?: ReactNode
  /** Ancho en escritorio: normal (512 px), amplio (672 px) o extra (768 px: detalles con mucha información). */
  ancho?: 'normal' | 'amplio' | 'extra'
}

/**
 * Panel que entra por la derecha (en celular ocupa toda la pantalla). Sirve para trabajar sin salir de la página,
 * p. ej. agendar un trabajo desde el calendario. Escape, la X o tocar afuera lo cierran; el foco no se escapa.
 */
export function PanelLateral({ abierto, titulo, subtitulo, onCerrar, children, pie, ancho = 'normal' }: Props) {
  const idTitulo = useId()
  const caja = useRef<HTMLDivElement>(null)
  const botonCerrar = useRef<HTMLButtonElement>(null)
  const { saliendo, cerrar } = useCapaModal({ abierto, onCerrar, caja, inicial: botonCerrar })

  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className={`absolute inset-0 bg-tinta/25 backdrop-blur-[2px] ${saliendo ? 'opacity-0 transition-opacity duration-200' : 'motion-safe:animate-desvanecer'}`}
        aria-hidden="true"
        onClick={cerrar}
      />
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={`relative flex h-full w-full flex-col bg-superficie shadow-panel sm:rounded-l-2xl ${
          ancho === 'extra' ? 'max-w-3xl' : ancho === 'amplio' ? 'max-w-2xl' : 'max-w-lg'
        } ${saliendo ? 'motion-safe:animate-salir-derecha' : 'motion-safe:animate-entrar-derecha'}`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-borde px-4 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 id={idTitulo} className="text-xl font-semibold tracking-tight">
              {titulo}
            </h2>
            {subtitulo && <p className="mt-1 text-tinta-suave">{subtitulo}</p>}
          </div>
          <button
            ref={botonCerrar}
            type="button"
            onClick={cerrar}
            aria-label="Cerrar"
            title="Cerrar (Esc)"
            className="-mr-1 flex size-11 shrink-0 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">{children}</div>
        {pie && (
          <div className="flex flex-wrap justify-end gap-3 border-t border-borde bg-sutil px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-bl-2xl sm:px-6">
            {pie}
          </div>
        )}
      </div>
    </div>
  )
}
