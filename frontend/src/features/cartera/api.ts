import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { useInvalidarDinero } from '../../api/dinero'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type { CuentaPorCobrar, DatosRecaudo, Recaudo } from '../facturacion/types'
import type { FiltrosCartera } from './filtros'
import type { Lado, LadoCartera, Movimientos, ResumenCartera } from './types'

const CARTERA = 'cartera'

/** Parámetros de la API. En el resumen el tercero no aplica (se elige en cada lado). */
function parametros(empresa: FiltroEmpresa, f: FiltrosCartera, lado?: Lado) {
  return {
    empresa,
    desde: f.desde,
    hasta: f.hasta,
    estado: f.estado,
    rango: f.rango,
    q: f.q,
    orden: f.orden,
    proyecto: f.proyecto,
    cliente: lado === 'COBRAR' ? f.tercero : null,
    proveedor: lado === 'PAGAR' ? f.tercero : null,
  }
}

export function useResumenCartera(empresa: FiltroEmpresa, f: FiltrosCartera, activo = true) {
  const p = parametros(empresa, f)
  return useQuery({
    queryKey: [CARTERA, 'resumen', p],
    queryFn: () => api<ResumenCartera>(conParametros('/cartera/resumen/', p)),
    placeholderData: keepPreviousData,
    enabled: activo,
    refetchInterval: 10 * 60 * 1000,
  })
}

export function useLadoCartera(lado: Lado, empresa: FiltroEmpresa, f: FiltrosCartera, activo = true) {
  const p = parametros(empresa, f, lado)
  const ruta = lado === 'COBRAR' ? '/cartera/por-cobrar/' : '/cartera/por-pagar/'
  return useQuery({
    queryKey: [CARTERA, lado, p],
    queryFn: () => api<LadoCartera>(conParametros(ruta, p)),
    placeholderData: keepPreviousData,
    enabled: activo,
  })
}

export function useMovimientos(lado: Lado, id: number) {
  return useQuery({
    queryKey: [CARTERA, 'movimientos', lado, id],
    queryFn: () => api<Movimientos>(conParametros('/cartera/movimientos/', { lado, id })),
  })
}

// --- Cuentas por cobrar y recaudos (E6-1, E6-2) -------------------------------------------------------------------

export interface FiltrosCuentasPorCobrar {
  empresa?: FiltroEmpresa
  cliente?: number | ''
  proyecto?: number | ''
  con_saldo?: 'true' | ''
  page_size?: number
}

export function useCuentasPorCobrar(filtros: FiltrosCuentasPorCobrar, activo = true) {
  return useQuery({
    queryKey: ['cuentas-por-cobrar', 'lista', filtros],
    queryFn: () => api<Paginado<CuentaPorCobrar>>(conParametros('/cuentas-por-cobrar/', { ...filtros })),
    enabled: activo,
  })
}

export function useRecaudos(filtros: { empresa?: FiltroEmpresa; cliente?: number | ''; page?: number }) {
  return useQuery({
    queryKey: ['recaudos', 'lista', filtros],
    queryFn: () => api<Paginado<Recaudo>>(conParametros('/recaudos/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function useRegistrarRecaudo() {
  const invalidar = useInvalidarDinero()
  return useMutation({
    mutationFn: (datos: DatosRecaudo) => api<Recaudo>('/recaudos/', { method: 'POST', body: JSON.stringify(datos) }),
    onSuccess: invalidar,
  })
}

export function useAnularRecaudo() {
  const invalidar = useInvalidarDinero()
  return useMutation({
    mutationFn: (id: number) => api<Recaudo>(`/recaudos/${id}/anular/`, { method: 'POST' }),
    onSuccess: invalidar,
  })
}

export function useAnularDocumento() {
  const invalidar = useInvalidarDinero()
  return useMutation({
    mutationFn: (id: number) => api<CuentaPorCobrar>(`/cuentas-por-cobrar/${id}/anular/`, { method: 'POST' }),
    onSuccess: invalidar,
  })
}
