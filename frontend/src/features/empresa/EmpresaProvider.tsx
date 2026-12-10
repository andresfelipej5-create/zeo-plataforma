import { useCallback, useState, type ReactNode } from 'react'
import { CLAVE_ALMACENAMIENTO, EmpresaContext, esFiltroEmpresa, type FiltroEmpresa } from './EmpresaContext'

function leerGuardada(): FiltroEmpresa {
  try {
    const guardada = localStorage.getItem(CLAVE_ALMACENAMIENTO)
    return esFiltroEmpresa(guardada) ? guardada : 'AMBAS'
  } catch {
    return 'AMBAS'
  }
}

/** Recuerda el filtro ZËO / JB / Ambas entre sesiones (localStorage). */
export function EmpresaProvider({ children }: { children: ReactNode }) {
  const [empresa, setEmpresaEstado] = useState<FiltroEmpresa>(leerGuardada)

  const setEmpresa = useCallback((nueva: FiltroEmpresa) => {
    setEmpresaEstado(nueva)
    try {
      localStorage.setItem(CLAVE_ALMACENAMIENTO, nueva)
    } catch {
      // Navegador sin almacenamiento: el filtro funciona igual, solo no se recuerda.
    }
  }, [])

  return <EmpresaContext.Provider value={{ empresa, setEmpresa }}>{children}</EmpresaContext.Provider>
}
