import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { useInvalidarDinero } from '../../api/dinero'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type {
  Costo,
  CostoSugerido,
  CuentasPorPagar,
  DatosCosto,
  DatosPago,
  Pago,
  ResumenCostos,
} from './types'

export interface FiltrosCostos {
  empresa?: FiltroEmpresa
  proyecto?: number | ''
  proveedor?: number | ''
  activo?: 'true' | 'false' | ''
  /** 'true' = solo los que tienen saldo por pagar. */
  con_saldo?: 'true' | 'false' | ''
  /** Fecha del servicio entre `desde` y `hasta` (consolidado de un periodo). */
  desde?: string
  hasta?: string
  page?: number
  page_size?: number
}

export interface FiltrosPagos {
  empresa?: FiltroEmpresa
  proveedor?: number | ''
  proyecto?: number | ''
  desde?: string
  hasta?: string
  page?: number
}

const COSTOS = 'costos'
const PAGOS = 'pagos-proveedor'

export function useCostos(filtros: FiltrosCostos, activo = true) {
  return useQuery({
    queryKey: [COSTOS, 'lista', filtros],
    queryFn: () => api<Paginado<Costo>>(conParametros('/costos/', { ...filtros })),
    placeholderData: keepPreviousData,
    enabled: activo,
  })
}

export function useResumenCostos(filtros: Omit<FiltrosCostos, 'page' | 'page_size'>, activo = true) {
  return useQuery({
    queryKey: [COSTOS, 'resumen', filtros],
    queryFn: () => api<ResumenCostos>(conParametros('/costos/resumen/', { ...filtros })),
    placeholderData: keepPreviousData,
    enabled: activo,
  })
}

export function useCostosSugeridos(proyecto: number, activo = true) {
  return useQuery({
    queryKey: [COSTOS, 'sugeridos', proyecto],
    queryFn: () => api<CostoSugerido[]>(conParametros('/costos/sugeridos/', { proyecto })),
    enabled: activo,
  })
}

/** Lo que se debe, por proveedor. Se refresca cada 10 minutos (para el recordatorio de Inicio). */
export function usePorPagar(empresa?: FiltroEmpresa, activo = true) {
  return useQuery({
    queryKey: [COSTOS, 'por-pagar', empresa ?? ''],
    queryFn: () => api<CuentasPorPagar>(conParametros('/costos/por-pagar/', { empresa })),
    enabled: activo,
    refetchInterval: 10 * 60 * 1000,
  })
}

export function usePagos(filtros: FiltrosPagos, activo = true) {
  return useQuery({
    queryKey: [PAGOS, 'lista', filtros],
    queryFn: () => api<Paginado<Pago>>(conParametros('/pagos-proveedor/', { ...filtros })),
    placeholderData: keepPreviousData,
    enabled: activo,
  })
}

/** Un costo o un pago cambia saldos en todas partes (costos, pagos, cartera): se refresca todo. */
const useInvalidar = useInvalidarDinero

export function cuerpoCosto(d: DatosCosto) {
  return {
    proyecto: d.proyecto,
    proveedor: d.proveedor,
    categoria: d.categoria,
    descripcion: d.descripcion,
    valor: d.valor || '0',
    fecha: d.fecha || null,
    numero_documento: d.numero_documento,
    notas: d.notas,
    // La empresa que paga (B-5): solo si se eligió; si no, el servidor usa la del trabajo.
    ...(d.empresa ? { empresa: d.empresa } : {}),
  }
}

export function useGuardarCosto() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: DatosCosto }) =>
      api<Costo>(id ? `/costos/${id}/` : '/costos/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(cuerpoCosto(datos)),
      }),
    onSuccess: invalidar,
  })
}

export interface LineaCosto {
  proveedor: number
  categoria: number
  descripcion: string
  valor: string
  fecha: string
}

export function useRegistrarCostos() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: ({ proyecto, costos }: { proyecto: number; costos: LineaCosto[] }) =>
      api<Costo[]>('/costos/registrar-varios/', { method: 'POST', body: JSON.stringify({ proyecto, costos }) }),
    onSuccess: invalidar,
  })
}

export function useAnularCosto() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: (id: number) => api<Costo>(`/costos/${id}/anular/`, { method: 'POST' }),
    onSuccess: invalidar,
  })
}

export function useRegistrarPago() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: (datos: DatosPago) => api<Pago>('/pagos-proveedor/', { method: 'POST', body: JSON.stringify(datos) }),
    onSuccess: invalidar,
  })
}

export function useAnularPago() {
  const invalidar = useInvalidar()
  return useMutation({
    mutationFn: (id: number) => api<Pago>(`/pagos-proveedor/${id}/anular/`, { method: 'POST' }),
    onSuccess: invalidar,
  })
}
