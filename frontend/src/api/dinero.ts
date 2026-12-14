import { useQueryClient } from '@tanstack/react-query'

/**
 * Todo lo que muestra saldos. Un costo, una factura o un pago cambia saldos en varias pantallas (costos, facturas,
 * cartera, inicio): al guardar cualquiera de ellos se refresca todo esto.
 */
export const CLAVES_DINERO = [
  'costos',
  'pagos-proveedor',
  'documentos-cobro',
  'cuentas-por-cobrar',
  'recaudos',
  'cartera',
  'rentabilidad',
  'tributario',
] as const

export function useInvalidarDinero() {
  const queryClient = useQueryClient()
  return () => {
    for (const clave of CLAVES_DINERO) void queryClient.invalidateQueries({ queryKey: [clave] })
  }
}
