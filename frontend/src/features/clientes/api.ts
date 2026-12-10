import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroActivo } from '../terceros/documento'
import type { Cliente, ClienteDetalle, Contacto, DatosCliente, DatosContacto } from './types'

export interface FiltrosClientes {
  search?: string
  activo?: FiltroActivo
  page?: number
}

const CLAVE = 'clientes'

export function useClientes(filtros: FiltrosClientes) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtros],
    queryFn: () => api<Paginado<Cliente>>(conParametros('/clientes/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function useCliente(id: number | null) {
  return useQuery({
    queryKey: [CLAVE, 'detalle', id],
    queryFn: () => api<ClienteDetalle>(`/clientes/${id}/`),
    enabled: id !== null,
  })
}

/** Crea (sin id) o actualiza (con id) un cliente. */
export function useGuardarCliente() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: Partial<DatosCliente> }) =>
      api<Cliente>(id ? `/clientes/${id}/` : '/clientes/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(datos),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

export function useGuardarContacto() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: Partial<DatosContacto> }) =>
      api<Contacto>(id ? `/contactos/${id}/` : '/contactos/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(datos),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}
