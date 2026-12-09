import { useCallback, useState } from 'react'

export const CLAVE_MENU = 'zeo.menu-colapsado'

function leerInicial(): boolean {
  try {
    const guardado = localStorage.getItem(CLAVE_MENU)
    if (guardado !== null) return guardado === '1'
  } catch {
    // Sin almacenamiento: se usa el valor por defecto.
  }
  // Sin preferencia guardada: en pantallas angostas (tablet vertical, celular) empieza oculto.
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 767px)').matches
    : false
}

/** Menú lateral expandido u oculto (solo iconos), recordado entre sesiones. */
export function useMenuColapsado() {
  const [colapsado, setColapsado] = useState(leerInicial)
  const alternar = useCallback(() => {
    setColapsado((actual) => {
      const nuevo = !actual
      try {
        localStorage.setItem(CLAVE_MENU, nuevo ? '1' : '0')
      } catch {
        // Ignorar: solo no se recuerda.
      }
      return nuevo
    })
  }, [])
  return { colapsado, alternar }
}
