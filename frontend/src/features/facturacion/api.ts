import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { useInvalidarDinero } from '../../api/dinero'
import { conParametros, type Paginado } from '../../api/tipos'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type {
  CalculoDocumento,
  CuentaPorCobrar,
  DatosDocumento,
  Documento,
  Eleccion,
  LecturaDian,
  LecturaLote,
  ResultadoLote,
} from './types'

export interface FiltrosDocumentos {
  empresa?: FiltroEmpresa
  proyecto?: number | ''
  cliente?: number | ''
  estado?: 'EMITIDO' | 'ANULADO' | ''
  /** Solo lo que falta por cobrar (sin anuladas). */
  con_saldo?: 'true' | ''
  desde?: string
  hasta?: string
  q?: string
  page?: number
  page_size?: number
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

/** Una factura con su saldo y pagos. `inicial`: la fila de la lista, para mostrar algo mientras llega el detalle. */
export function useDocumento(id: number | null, inicial?: CuentaPorCobrar) {
  return useQuery({
    queryKey: ['cuentas-por-cobrar', 'detalle', id],
    queryFn: () => api<CuentaPorCobrar>(`/cuentas-por-cobrar/${id}/`),
    enabled: id !== null,
    placeholderData: inicial,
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

/** Carga de facturas (T-55): uno o varios archivos (.xml, .zip de la DIAN o .zip con muchas). No guarda nada. */
export function useLeerDianLote() {
  return useMutation({
    mutationFn: (archivos: File[]) => {
      const datos = new FormData()
      for (const archivo of archivos) datos.append('archivo', archivo)
      return api<LecturaLote>('/documentos-cobro/leer-dian-lote/', { method: 'POST', body: datos })
    },
  })
}

/** Registra las facturas elegidas: se vuelven a mandar los archivos y el trabajo de cada una. */
export function useRegistrarDianLote() {
  const invalidar = useInvalidarDinero()
  return useMutation({
    mutationFn: ({ archivos, elecciones }: { archivos: File[]; elecciones: Record<string, Eleccion> }) => {
      const datos = new FormData()
      for (const archivo of archivos) datos.append('archivo', archivo)
      datos.append('elecciones', JSON.stringify(elecciones))
      return api<{ resultados: ResultadoLote[] }>('/documentos-cobro/registrar-dian-lote/', {
        method: 'POST',
        body: datos,
      })
    },
    onSuccess: invalidar,
  })
}

/** Lee la factura electrónica de la DIAN (.zip o .xml suelto, E5-3). No guarda nada. */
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
