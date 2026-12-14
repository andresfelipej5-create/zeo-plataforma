import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icono } from './Icono'

interface Props {
  /** Lo que explica el globo: una o dos frases cortas. */
  children: ReactNode
  /** De qué es la ayuda, para lectores de pantalla («Ayuda: Valor que salió»). */
  sobre: string
  /** Título opcional en negrita dentro del globo. */
  titulo?: string
  className?: string
}

const ANCHO = 288 // px: ancho máximo del globo (w-72)
const MARGEN = 8 // px: distancia mínima al borde de la pantalla
const DEMORA_HOVER = 120 // ms

/**
 * Ayuda contextual (UX_UI.md §7): un icono ⓘ discreto que abre un globo con la explicación. Así la pantalla muestra
 * solo lo esencial y la explicación aparece cuando se necesita.
 * - Con mouse se abre al pasar por encima; con toque o teclado, al tocarlo (en el celular no hay «pasar por encima»).
 * - Se cierra al tocar afuera, con Escape, con la ✕ o al quitar el mouse (si no se fijó con un clic).
 * - El globo va en un portal con posición fija: no lo recortan los paneles con scroll y nunca se sale de la pantalla.
 */
export function Ayuda({ children, sobre, titulo, className = '' }: Props) {
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const globo = useRef<HTMLDivElement>(null)
  const temporizador = useRef<number | undefined>(undefined)
  const [abierto, setAbierto] = useState(false)
  /** Abierto con un clic o toque: no se cierra al quitar el mouse. */
  const [fijado, setFijado] = useState(false)
  const [posicion, setPosicion] = useState<{ top: number; left: number; arriba: boolean } | null>(null)

  const cerrar = useCallback(() => {
    window.clearTimeout(temporizador.current)
    setAbierto(false)
    setFijado(false)
  }, [])

  const ubicar = useCallback(() => {
    const caja = boton.current?.getBoundingClientRect()
    if (!caja) return
    const ancho = Math.min(ANCHO, window.innerWidth - MARGEN * 2)
    const left = Math.min(Math.max(caja.left + caja.width / 2 - ancho / 2, MARGEN), window.innerWidth - ancho - MARGEN)
    const alto = globo.current?.offsetHeight ?? 0
    const cabeAbajo = caja.bottom + MARGEN + alto <= window.innerHeight
    const arriba = !cabeAbajo && caja.top - MARGEN - alto >= 0
    setPosicion({ top: arriba ? caja.top - MARGEN - alto : caja.bottom + MARGEN, left, arriba })
  }, [])

  useLayoutEffect(() => {
    if (abierto) ubicar()
  }, [abierto, ubicar])

  useEffect(() => {
    if (!abierto) return
    const afuera = (e: PointerEvent) => {
      const objetivo = e.target as Node
      if (!boton.current?.contains(objetivo) && !globo.current?.contains(objetivo)) cerrar()
    }
    // En captura y sin propagar: Escape cierra el globo, no el panel o diálogo donde está.
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        cerrar()
        boton.current?.focus()
      }
    }
    document.addEventListener('pointerdown', afuera)
    window.addEventListener('keydown', tecla, true)
    window.addEventListener('resize', ubicar)
    window.addEventListener('scroll', ubicar, true)
    return () => {
      document.removeEventListener('pointerdown', afuera)
      window.removeEventListener('keydown', tecla, true)
      window.removeEventListener('resize', ubicar)
      window.removeEventListener('scroll', ubicar, true)
    }
  }, [abierto, cerrar, ubicar])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  function entrarMouse(e: React.PointerEvent) {
    if (e.pointerType !== 'mouse') return
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setAbierto(true), DEMORA_HOVER)
  }

  function salirMouse(e: React.PointerEvent) {
    if (e.pointerType !== 'mouse' || fijado) return
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setAbierto(false), DEMORA_HOVER)
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        // Solo «Ayuda»: va junto a la etiqueta del campo y no debe competir con ella como nombre del campo.
        aria-label="Ayuda"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => {
          if (abierto && fijado) cerrar()
          else {
            setAbierto(true)
            setFijado(true)
          }
        }}
        onPointerEnter={entrarMouse}
        onPointerLeave={salirMouse}
        className={`area-tactil inline-flex size-6 shrink-0 items-center justify-center rounded-full align-middle text-tinta-tenue transition-colors hover:bg-acento-suave hover:text-acento focus-visible:text-acento aria-expanded:bg-acento-suave aria-expanded:text-acento ${className}`}
      >
        <Icono nombre="info" className="size-4" />
      </button>
      {abierto &&
        createPortal(
          <div
            ref={globo}
            id={id}
            role="dialog"
            aria-label={titulo ?? `Ayuda: ${sobre}`}
            onPointerEnter={entrarMouse}
            onPointerLeave={salirMouse}
            style={{
              top: posicion?.top ?? -9999,
              left: posicion?.left ?? -9999,
              width: `min(${ANCHO}px, calc(100vw - ${MARGEN * 2}px))`,
            }}
            className={`fixed z-[60] rounded-xl border border-borde bg-superficie p-3 pr-9 text-sm leading-relaxed font-normal text-tinta shadow-flotante motion-safe:animate-escalar ${
              posicion?.arriba ? 'origin-bottom' : 'origin-top'
            }`}
          >
            {titulo && <p className="mb-1 font-semibold">{titulo}</p>}
            <div className="text-tinta-suave">{children}</div>
            <button
              type="button"
              aria-label="Cerrar la ayuda"
              onClick={() => {
                cerrar()
                boton.current?.focus()
              }}
              className="absolute top-2 right-2 inline-flex size-6 items-center justify-center rounded-full text-tinta-tenue hover:bg-sutil hover:text-tinta"
            >
              <Icono nombre="cerrar" className="size-3.5" />
            </button>
          </div>,
          document.body,
        )}
    </>
  )
}
