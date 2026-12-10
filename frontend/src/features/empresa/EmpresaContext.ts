import { createContext, useContext } from 'react'

/** Códigos de empresa del backend (core_empresa.codigo). */
export type CodigoEmpresa = 'ZEO' | 'JB'
/** Filtro global de la barra superior: una empresa o las dos. */
export type FiltroEmpresa = CodigoEmpresa | 'AMBAS'

export const OPCIONES_EMPRESA: { valor: FiltroEmpresa; etiqueta: string }[] = [
  { valor: 'ZEO', etiqueta: 'ZËO' },
  { valor: 'JB', etiqueta: 'JB' },
  { valor: 'AMBAS', etiqueta: 'Ambas' },
]

export const CLAVE_ALMACENAMIENTO = 'zeo.empresa'

export interface EstadoEmpresa {
  empresa: FiltroEmpresa
  setEmpresa: (empresa: FiltroEmpresa) => void
}

export const EmpresaContext = createContext<EstadoEmpresa | null>(null)

export function useEmpresa(): EstadoEmpresa {
  const ctx = useContext(EmpresaContext)
  if (!ctx) throw new Error('useEmpresa debe usarse dentro de <EmpresaProvider>')
  return ctx
}

export function esFiltroEmpresa(valor: unknown): valor is FiltroEmpresa {
  return OPCIONES_EMPRESA.some((o) => o.valor === valor)
}

/** Parámetro `empresa` para la API: sin parámetro cuando son las dos. */
export function parametroEmpresa(empresa: FiltroEmpresa): { empresa?: CodigoEmpresa } {
  return empresa === 'AMBAS' ? {} : { empresa }
}
