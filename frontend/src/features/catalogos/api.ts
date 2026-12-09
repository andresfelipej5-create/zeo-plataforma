import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'

export interface Categoria {
  id: number
  codigo: string
  nombre: string
  orden: number
  activo: boolean
}

export interface Cuenta {
  id: number
  codigo: string
  nombre: string
  entidad: string
  activo: boolean
}

/** Los catálogos casi no cambian: se guardan en caché 10 minutos. */
const DIEZ_MINUTOS = 10 * 60 * 1000

export function useCategorias() {
  return useQuery({
    queryKey: ['catalogos', 'categorias'],
    queryFn: () => api<Categoria[]>('/categorias/?activo=true'),
    staleTime: DIEZ_MINUTOS,
  })
}

export function useCuentas() {
  return useQuery({
    queryKey: ['catalogos', 'cuentas'],
    queryFn: () => api<Cuenta[]>('/cuentas/?activo=true'),
    staleTime: DIEZ_MINUTOS,
  })
}
