import { useSyncExternalStore } from 'react'

/** ¿La pantalla cumple la consulta? (p. ej. `(max-width: 639px)`). Sin matchMedia (pruebas) responde `false`. */
export function useMedia(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
      const lista = window.matchMedia(consulta)
      lista.addEventListener('change', avisar)
      return () => lista.removeEventListener('change', avisar)
    },
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(consulta).matches,
    () => false,
  )
}

/** Celular (menos de 640 px de ancho). */
export function useEsCelular(): boolean {
  return useMedia('(max-width: 639px)')
}
