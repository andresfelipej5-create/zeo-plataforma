import { useId, useRef, type ReactNode } from 'react'
import { Boton } from './Boton'
import { Icono } from './Icono'
import { useCapaModal } from './useCapaModal'

interface Props {
  abierto: boolean
  titulo: string
  children: ReactNode
  textoConfirmar: string
  textoCancelar?: string
  onConfirmar: () => void
  onCancelar: () => void
  /** Botón de confirmar en rojo (anular, desactivar). */
  peligro?: boolean
  cargando?: boolean
}

/** Confirmación antes de una acción importante, con resumen de lo que va a pasar (UX_UI.md §2.7). */
export function Dialogo({
  abierto,
  titulo,
  children,
  textoConfirmar,
  textoCancelar = 'Cancelar',
  onConfirmar,
  onCancelar,
  peligro = false,
  cargando = false,
}: Props) {
  const idTitulo = useId()
  const caja = useRef<HTMLDivElement>(null)
  // Al abrir: foco en "Cancelar" (la opción segura).
  const cancelar = useRef<HTMLButtonElement>(null)
  const { saliendo, cerrar } = useCapaModal({ abierto, onCerrar: onCancelar, caja, inicial: cancelar, duracionSalida: 150 })

  if (!abierto) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
      <div
        className={`absolute inset-0 bg-tinta/35 backdrop-blur-[2px] ${saliendo ? 'opacity-0 transition-opacity duration-150' : 'motion-safe:animate-desvanecer'}`}
        aria-hidden="true"
        onClick={cargando ? undefined : cerrar}
      />
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={`relative w-full max-w-md rounded-2xl bg-superficie p-6 shadow-flotante ${
          saliendo ? 'scale-[0.97] opacity-0 transition-[opacity,transform] duration-150' : 'motion-safe:animate-escalar'
        }`}
      >
        <div className="flex gap-4">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-full ${
              peligro ? 'bg-peligro-suave text-peligro' : 'bg-acento-suave text-acento'
            }`}
          >
            <Icono nombre={peligro ? 'alerta' : 'ayuda'} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={idTitulo} className="text-lg font-semibold tracking-tight">
              {titulo}
            </h2>
            <div className="mt-2 text-tinta-suave">{children}</div>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Boton ref={cancelar} variante="secundario" onClick={cerrar} disabled={cargando}>
            {textoCancelar}
          </Boton>
          <Boton variante={peligro ? 'peligro' : 'principal'} onClick={onConfirmar} cargando={cargando}>
            {textoConfirmar}
          </Boton>
        </div>
      </div>
    </div>
  )
}
