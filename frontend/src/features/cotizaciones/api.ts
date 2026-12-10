import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros, type Paginado } from '../../api/tipos'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type {
  AccionCotizacion,
  Cotizacion,
  CotizacionFila,
  EncabezadoCotizacion,
  ItemCotizacion,
  ResumenHistorial,
  VistaPrevia,
} from './types'

export interface FiltrosCotizaciones {
  empresa?: CodigoEmpresa
  search?: string
  estado?: string
  anio?: number | ''
  mes?: number | ''
  cliente?: number | ''
  /** 'AAAA-MM-DD', incluidos. */
  desde?: string
  hasta?: string
  page?: number
}

const CLAVE = 'cotizaciones'

export function useCotizaciones(filtros: FiltrosCotizaciones) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtros],
    queryFn: () => api<Paginado<CotizacionFila>>(conParametros('/cotizaciones/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

/** Cantidad y valor por estado con los filtros de la lista (sin estado ni página). */
export function useResumenCotizaciones(filtros: Omit<FiltrosCotizaciones, 'estado' | 'page'>) {
  return useQuery({
    queryKey: [CLAVE, 'resumen', filtros],
    queryFn: () => api<ResumenHistorial>(conParametros('/cotizaciones/resumen/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

/** Número que tendrá la próxima cotización (no lo reserva: se asigna al guardar). */
export function useNumeroSugerido(empresa: CodigoEmpresa, fecha: string, activo: boolean) {
  return useQuery({
    queryKey: [CLAVE, 'siguiente-numero', empresa, fecha],
    queryFn: () =>
      api<{ numero: string }>(conParametros('/cotizaciones/siguiente-numero/', { empresa, fecha })),
    enabled: activo && Boolean(fecha),
  })
}

export function useCotizacion(id: number | null) {
  return useQuery({
    queryKey: [CLAVE, 'detalle', id],
    queryFn: () => api<Cotizacion>(`/cotizaciones/${id}/`),
    enabled: id !== null,
  })
}

/** Lo que se envía al guardar: números vacíos se mandan como null o con su valor por defecto. */
export function cuerpoCotizacion(encabezado: EncabezadoCotizacion, items: ItemCotizacion[]) {
  return {
    ...encabezado,
    validez_dias: Number(encabezado.validez_dias || 0),
    plazo_pago_dias: Number(encabezado.plazo_pago_dias || 0),
    items: items.map((i) => ({
      categoria: i.categoria,
      descripcion: i.descripcion,
      cantidad: i.cantidad || '0',
      dias: i.dias || '0',
      dias_viaje: i.dias_viaje || '0',
      valor_unitario: i.valor_unitario || '0',
      fuente: i.fuente,
      proveedor: i.fuente === 'PROVEEDOR' ? i.proveedor : null,
      costo_unitario_estimado: i.fuente === 'PROVEEDOR' ? i.costo_unitario_estimado || null : null,
      notas: i.notas,
    })),
  }
}

export function useGuardarCotizacion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, cuerpo }: { id?: number; cuerpo: ReturnType<typeof cuerpoCotizacion> }) =>
      api<Cotizacion>(id ? `/cotizaciones/${id}/` : '/cotizaciones/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(cuerpo),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [CLAVE] }),
  })
}

export function useAccionCotizacion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      accion,
      cuerpo,
    }: {
      id: number
      accion: AccionCotizacion | 'duplicar' | 'ajustar'
      /** Al aprobar: {fecha_inicio, fecha_fin} opcionales del proyecto que se crea. */
      cuerpo?: Record<string, unknown>
    }) =>
      api<Cotizacion>(`/cotizaciones/${id}/${accion}/`, {
        method: 'POST',
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      }),
    onSuccess: (_datos, { accion }) => {
      void queryClient.invalidateQueries({ queryKey: [CLAVE] })
      // Aprobar crea el proyecto (o, si es una versión nueva, le cambia el valor): los proyectos cambian.
      if (accion === 'aprobar') void queryClient.invalidateQueries({ queryKey: ['proyectos'] })
    },
  })
}

/** Totales calculados por el servidor mientras se edita (el frontend no calcula dinero). */
export function useVistaPrevia(cuerpo: ReturnType<typeof cuerpoCotizacion> | null) {
  return useQuery({
    queryKey: [CLAVE, 'vista-previa', cuerpo],
    queryFn: () =>
      api<VistaPrevia>('/cotizaciones/vista-previa/', {
        method: 'POST',
        body: JSON.stringify({
          empresa: cuerpo!.empresa,
          fecha: cuerpo!.fecha,
          sumar_retenciones: cuerpo!.sumar_retenciones,
          items: cuerpo!.items.map((i) => ({
            cantidad: i.cantidad,
            dias: i.dias,
            dias_viaje: i.dias_viaje,
            valor_unitario: i.valor_unitario,
            costo_unitario_estimado: i.costo_unitario_estimado,
            fuente: i.fuente,
          })),
        }),
      }),
    enabled: cuerpo !== null,
    placeholderData: keepPreviousData,
    retry: false,
  })
}
