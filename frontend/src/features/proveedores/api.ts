import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroActivo } from '../terceros/documento'
import type { DatosProveedor, Proveedor } from './types'

export interface FiltrosProveedores {
  search?: string
  activo?: FiltroActivo
  categorias?: number | ''
  page?: number
}

const CLAVE = 'proveedores'

export function useProveedores(filtros: FiltrosProveedores) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtros],
    queryFn: () => api<Paginado<Proveedor>>(conParametros('/proveedores/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function useProveedor(id: number | null) {
  return useQuery({
    queryKey: [CLAVE, 'detalle', id],
    queryFn: () => api<Proveedor>(`/proveedores/${id}/`),
    enabled: id !== null,
  })
}

/** Crea (sin id) o actualiza (con id) un proveedor. */
export function useGuardarProveedor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: Partial<DatosProveedor> }) =>
      api<Proveedor>(id ? `/proveedores/${id}/` : '/proveedores/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(datos),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}
