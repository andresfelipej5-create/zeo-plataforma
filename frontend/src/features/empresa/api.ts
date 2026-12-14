import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import type { CodigoEmpresa } from './EmpresaContext'

export interface Empresa {
  id: number
  codigo: CodigoEmpresa
  nombre: string
}

/** Las empresas activas (ZËO y JB), para elegir cuál paga o cobra. Cambian muy poco. */
export function useEmpresas() {
  return useQuery({
    queryKey: ['empresas'],
    queryFn: () => api<Empresa[]>('/empresas/'),
    staleTime: 60 * 60 * 1000,
  })
}