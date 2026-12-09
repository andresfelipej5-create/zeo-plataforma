import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** ¿Se pueden animar las salidas? No con «reducir movimiento» ni donde no hay matchMedia (pruebas). */
function puedeAnimar(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    : false
}

/** Capas abiertas, la última encima: solo ella responde al teclado (un diálogo dentro de un panel). */
const pila: symbol[] = []

/**
 * Comportamiento común de paneles y diálogos: foco atrapado (Tab no se escapa a la página de atrás), Escape para
 * cerrar, scroll del fondo bloqueado, foco devuelto a donde estaba al cerrar y una salida animada corta.
 * `inicial` es el elemento que recibe el foco al abrir. `cerrar()` anima y luego llama a `onCerrar`.
 */
export function useCapaModal({
  abierto,
  onCerrar,
  caja,
  inicial,
  duracionSalida = 200,
}: {
  abierto: boolean
  onCerrar: () => void
  caja: RefObject<HTMLElement | null>
  inicial: RefObject<HTMLElement | null>
  duracionSalida?: number
}) {
  const [saliendo, setSaliendo] = useState(false)
  const alCerrar = useRef(onCerrar)
  const temporizador = useRef<number | undefined>(undefined)

  useEffect(() => {
    alCerrar.current = onCerrar
  })

  const cerrar = useCallback(() => {
    if (!puedeAnimar()) {
      alCerrar.current()
      return
    }
    setSaliendo(true)
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => {
      setSaliendo(false)
      alCerrar.current()
    }, duracionSalida)
  }, [duracionSalida])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  useEffect(() => {
    if (!abierto) return
    const anterior = document.activeElement as HTMLElement | null
    inicial.current?.focus()
    const yo = Symbol('capa')
    pila.push(yo)
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const alTeclear = (e: globalThis.KeyboardEvent) => {
      if (pila[pila.length - 1] !== yo) return
      if (e.key === 'Escape') {
        cerrar()
        return
      }
      if (e.key !== 'Tab' || !caja.current) return
      const lista = Array.from(caja.current.querySelectorAll<HTMLElement>(ENFOCABLES))
      if (lista.length < 2) return
      const primero = lista[0]
      const ultimo = lista[lista.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero.focus()
      } else if (!caja.current.contains(document.activeElement)) {
        e.preventDefault()
        primero.focus()
      }
    }
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      pila.splice(pila.indexOf(yo), 1)
      if (pila.length === 0) document.body.style.overflow = overflowAnterior
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true })
    }
    // `caja` e `inicial` son refs estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, cerrar])

  return { saliendo, cerrar }
}
