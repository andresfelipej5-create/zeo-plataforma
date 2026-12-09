import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { useInvalidarDinero } from '../../api/dinero'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type { CalculoDocumento, CuentaPorCobrar, DatosDocumento, Documento, LecturaDian } from './types'

export interface FiltrosDocumentos {
  empresa?: FiltroEmpresa
  proyecto?: number | ''
  cliente?: number | ''
  estado?: 'EMITIDO' | 'ANULADO' | ''
  desde?: string
  hasta?: string
  q?: string
  page?: number
}

/** Facturas con su saldo (la lista de facturación muestra cuánto falta por cobrar de cada una). */
export function useDocumentos(filtros: FiltrosDocumentos, activo = true) {
  return useQuery({
    queryKey: ['cuentas-por-cobrar', 'documentos', filtros],
    queryFn: () => api<Paginado<CuentaPorCobrar>>(conParametros('/cuentas-por-cobrar/', { ...filtros })),
    placeholderData: keepPreviousData,
    enabled: activo,
  })
}

export function useDocumento(id: number | null) {
  return useQuery({
    queryKey: ['cuentas-por-cobrar', 'detalle', id],
    queryFn: () => api<CuentaPorCobrar>(`/cuentas-por-cobrar/${id}/`),
    enabled: id !== null,
  })
}

/** Vista previa (no guarda): tipo, IVA, total, vencimiento y retenciones esperadas. */
export function useCalcularDocumento(
  datos: (Pick<DatosDocumento, 'proyecto' | 'fecha_emision' | 'dias_pago'> & { subtotal: string }) | null,
) {
  return useQuery({
    queryKey: ['documentos-cobro', 'calcular', datos],
    queryFn: () =>
      api<CalculoDocumento>('/documentos-cobro/calcular/', { method: 'POST', body: JSON.stringify(datos) }),
    enabled: datos !== null,
    placeholderData: keepPreviousData,
  })
}

/** Lee el .zip de la factura electrónica de la DIAN (E5-3). No guarda nada. */
export function useLeerDian() {
  return useMutation({
    mutationFn: (archivo: File) => {
      const datos = new FormData()
      datos.append('archivo', archivo)
      return api<LecturaDian>('/documentos-cobro/leer-dian/', { method: 'POST', body: datos })
    },
  })
}

export function useRegistrarDocumento() {
  const invalidar = useInvalidarDinero()
  return useMutation({
    mutationFn: (datos: DatosDocumento) =>
      api<Documento>('/documentos-cobro/', { method: 'POST', body: JSON.stringify(datos) }),
    onSuccess: invalidar,
  })
}
