import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import { useInvalidarDinero } from '../../api/dinero'
import type {
  CategoriaEgreso,
  DatosEgreso,
  DatosGastoFijo,
  DestinoCompra,
  Egreso,
  FacturaEgreso,
  GastoFijo,
  LecturaCompras,
  MesGastosFijos,
  ResultadoCompra,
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

/** Un egreso o una factura de proveedor cambia lo de Egresos y también Cartera (lo que salió y lo que se debe, E10-4). */
function refrescar(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: [CLAVE] })
  return queryClient.invalidateQueries({ queryKey: ['cartera'] })
}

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
    gasto_fijo: d.factura ? null : d.gasto_fijo,
    ...(d.factura ? { factura: d.factura, retencion: d.retencion || '0' } : {}),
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
    onSuccess: () => refrescar(queryClient),
  })
}

export function useAnularEgreso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<Egreso>(`/egresos/${id}/anular/`, { method: 'POST' }),
    onSuccess: () => refrescar(queryClient),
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
    onSuccess: () => refrescar(queryClient),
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
    onSuccess: () => refrescar(queryClient),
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
    onSuccess: () => refrescar(queryClient),
  })
}
// --- Facturas de proveedores (T-56): también bajo la clave de egresos, porque un pago cambia su saldo -------------

/** Facturas de proveedores por pagar (con saldo), las que vencen primero arriba. */
export function useFacturasPorPagar(empresa?: FiltroEmpresa) {
  return useQuery({
    queryKey: [CLAVE, 'facturas', 'pendientes', empresa ?? ''],
    queryFn: () =>
      api<Paginado<FacturaEgreso>>(conParametros('/facturas-egreso/', { pendientes: 'true', empresa, page_size: 500 })),
  })
}

/** Una factura de proveedor con lo pagado y el saldo (p. ej. para pagarla desde Cartera). */
export function useFacturaEgreso(id: number) {
  return useQuery({
    queryKey: [CLAVE, 'facturas', 'detalle', id],
    queryFn: () => api<FacturaEgreso>(`/facturas-egreso/${id}/`),
  })
}

/** Lee una o varias facturas de compra de la DIAN. No guarda nada. */
export function useLeerCompras() {
  return useMutation({
    mutationFn: (archivos: File[]) => {
      const datos = new FormData()
      for (const archivo of archivos) datos.append('archivo', archivo)
      return api<LecturaCompras>('/facturas-egreso/leer-dian/', { method: 'POST', body: datos })
    },
  })
}

/** Registra las facturas elegidas: se vuelven a mandar los archivos y a dónde va cada una. */
export function useRegistrarCompras() {
  const queryClient = useQueryClient()
  const invalidarDinero = useInvalidarDinero()
  return useMutation({
    mutationFn: ({ archivos, elecciones }: { archivos: File[]; elecciones: Record<string, DestinoCompra> }) => {
      const datos = new FormData()
      for (const archivo of archivos) datos.append('archivo', archivo)
      datos.append('elecciones', JSON.stringify(elecciones))
      return api<{ resultados: ResultadoCompra[] }>('/facturas-egreso/registrar-dian/', { method: 'POST', body: datos })
    },
    onSuccess: () => {
      // Una factura puede quedar como costo de un trabajo: también cambia Cartera.
      invalidarDinero()
      void queryClient.invalidateQueries({ queryKey: [CLAVE] })
    },
  })
}

export function useAnularFacturaEgreso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api<FacturaEgreso>(`/facturas-egreso/${id}/anular/`, { method: 'POST' }),
    onSuccess: () => refrescar(queryClient),
  })
}