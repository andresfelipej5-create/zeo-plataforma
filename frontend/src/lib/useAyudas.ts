import { useState } from 'react'

export const CLAVE_AYUDAS = 'zeo.ayudas'

/** Mostrar u ocultar las guías cortas de los formularios. Visibles por defecto; se recuerda en este equipo. */
export function useAyudas() {
  const [ayudas, setAyudas] = useState(() => localStorage.getItem(CLAVE_AYUDAS) !== '0')
  const alternar = () =>
    setAyudas((actual) => {
      localStorage.setItem(CLAVE_AYUDAS, actual ? '0' : '1')
      return !actual
    })
  return { ayudas, alternar }
}
