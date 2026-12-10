import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type {
  CategoriaEgreso,
  DatosEgreso,
  DatosGastoFijo,
  Egreso,
  GastoFijo,
  MesGastosFijos,
  ResumenEgresos,
} from './types'

export interface FiltrosEgresos {
  empresa?: FiltroEmpresa
  categoria?: number | ''
  activo?: 'true' | 'false' | ''
  desde?: string
  hasta?: string
  q?: string
  page?: number
}

const CLAVE = 'egresos'

export function useCategoriasEgreso() {
  return useQuery({
    queryKey: ['catalogos', 'categorias-egreso'],
    queryFn: () => api<CategoriaEgreso[]>('/categorias-egreso/?activo=true'),
    staleTime: 10 * 60 * 1000,
  })
}

export function useEgresos(filtros: FiltrosEgresos) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtros],
    queryFn: () => api<Paginado<Egreso>>(conParametros('/egresos/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

/** Total y reparto por categoría de TODOS los egresos filtrados (no solo los de la página). */
export function useResumenEgresos(filtros: Omit<FiltrosEgresos, 'page'>) {
  return useQuery({
    queryKey: [CLAVE, 'resumen', filtros],
    queryFn: () => api<ResumenEgresos>(conParametros('/egresos/resumen/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function cuerpoEgreso(d: DatosEgreso) {
  const esProveedor = d.proveedor !== null
  return {
    empresa: d.empresa,
    fecha: d.fecha || null,
    categoria: d.categoria,
    concepto: d.concepto.trim(),
    valor: d.valor || '0',
    cuenta: d.cuenta,
    proveedor: d.proveedor,
    beneficiario: esProveedor ? '' : d.beneficiario.trim(),
    gasto_fijo: d.gasto_fijo,
    referencia: d.referencia,
    notas: d.notas,
  }
}

export function useGuardarEgreso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: DatosEgreso }) =>
      api<Egreso>(id ? `/egresos/${id}/` : '/egresos/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(cuerpoEgreso(datos)),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

export function useAnularEgreso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<Egreso>(`/egresos/${id}/anular/`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

// --- Gastos fijos (E10-2): bajo la misma clave, porque un egreso cambia lo pagado de su gasto fijo ---------------

/** Todos los gastos fijos (activos e inactivos) de la empresa de la barra. Son pocos: sin paginar. */
export function useGastosFijos(empresa?: FiltroEmpresa) {
  return useQuery({
    queryKey: [CLAVE, 'gastos-fijos', empresa ?? ''],
    queryFn: () => api<GastoFijo[]>(conParametros('/gastos-fijos/', { empresa })),
  })
}

/** Planeado vs pagado del mes ('AAAA-MM'). */
export function useMesGastosFijos(periodo: string, empresa?: FiltroEmpresa) {
  return useQuery({
    queryKey: [CLAVE, 'gastos-fijos-mes', periodo, empresa ?? ''],
    queryFn: () => api<MesGastosFijos>(conParametros('/gastos-fijos/mes/', { periodo, empresa })),
    placeholderData: keepPreviousData,
    enabled: periodo !== '',
  })
}

export function useGuardarGastoFijo() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: Partial<DatosGastoFijo> & { activo?: boolean } }) =>
      api<GastoFijo>(id ? `/gastos-fijos/${id}/` : '/gastos-fijos/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(datos),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

export function usePrepararMes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ periodo, empresa }: { periodo: string; empresa?: FiltroEmpresa }) =>
      api<{ creados: number }>('/gastos-fijos/preparar-mes/', {
        method: 'POST',
        body: JSON.stringify({ periodo, empresa: empresa ?? '' }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

export function usePlanearMes() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, periodo, valor }: { id: number; periodo: string; valor: string }) =>
      api<{ plan: number; periodo: string; valor: string }>(`/gastos-fijos/${id}/plan/`, {
        method: 'POST',
        body: JSON.stringify({ periodo, valor: valor || '0' }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}