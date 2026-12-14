import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { textoDias, type EstadoObligacion } from '../cartera/types'
import type { CuentaPorCobrar } from './types'

/**
 * Estado de una factura de un vistazo (T-64), en blanco y negro: se calcula con lo que ya manda el servidor
 * (saldo, lo recibido y retenido, `estado_pago`); no es una regla nueva.
 * - Vencida: le falta algo y ya pasó la fecha de pago (manda sobre «abonada»).
 * - Abonada: el cliente ya pagó una parte. Pendiente: no ha pagado nada. Pagada: saldo en cero.
 */
export type EstadoFactura = 'PENDIENTE' | 'ABONADA' | 'VENCIDA' | 'PAGADA' | 'ANULADA'

type DatosEstado = Pick<CuentaPorCobrar, 'estado' | 'estado_pago' | 'saldo' | 'recibido' | 'retenido'>

/** Lo cubierto de la factura: dinero recibido más retenciones. */
export const cobradoDe = (d: Pick<CuentaPorCobrar, 'recibido' | 'retenido'>) => sumarDecimales([d.recibido, d.retenido])

export function estadoFactura(d: DatosEstado): EstadoFactura {
  if (d.estado === 'ANULADO' || d.estado_pago === 'ANULADO') return 'ANULADA'
  if (aCentavos(d.saldo) <= 0n) return 'PAGADA'
  if (d.estado_pago === 'VENCIDO') return 'VENCIDA'
  return aCentavos(cobradoDe(d)) > 0n ? 'ABONADA' : 'PENDIENTE'
}

/** Parte cobrada, de 0 a 100 (para la barrita de avance). */
export function porcentajeCobrado(d: Pick<CuentaPorCobrar, 'total' | 'recibido' | 'retenido'>): number {
  const total = aCentavos(d.total)
  if (total <= 0n) return 0
  const cobrado = aCentavos(cobradoDe(d))
  const p = Number((cobrado * 1000n) / total) / 10
  return Math.max(0, Math.min(100, p))
}

/** «Venció hace 12 días», «Vence en 5 días»… o nada si está pagada o anulada. */
export function textoVencimiento(d: Pick<CuentaPorCobrar, 'dias' | 'estado_pago'>, estado: EstadoFactura): string {
  if (estado === 'PAGADA' || estado === 'ANULADA') return ''
  return textoDias(d.dias, d.estado_pago as EstadoObligacion)
}

/** Etiqueta y estilo de cada estado: solo negro, grises y bordes; siempre con texto (nunca solo el estilo). */
export const ESTILO_FACTURA: Record<EstadoFactura, { etiqueta: string; plural: string; clase: string }> = {
  VENCIDA: { etiqueta: 'Vencida', plural: 'Vencidas', clase: 'border-tinta bg-tinta text-sobre-acento' },
  PENDIENTE: { etiqueta: 'Pendiente', plural: 'Pendientes', clase: 'border-tinta bg-superficie text-tinta' },
  ABONADA: { etiqueta: 'Abonada', plural: 'Abonadas', clase: 'border-borde-fuerte bg-hundido text-tinta' },
  PAGADA: { etiqueta: 'Pagada', plural: 'Pagadas', clase: 'border-transparent bg-transparent text-tinta-suave' },
  ANULADA: {
    etiqueta: 'Anulada',
    plural: 'Anuladas',
    clase: 'border-dashed border-borde-fuerte bg-transparent text-tinta-suave line-through',
  },
}

/** Filtro rápido de la lista. «Todas» son las vigentes; las anuladas van aparte. */
export type FiltroEstado = 'TODAS' | EstadoFactura

export const FILTROS_ESTADO: { valor: FiltroEstado; etiqueta: string }[] = [
  { valor: 'TODAS', etiqueta: 'Todas' },
  { valor: 'PENDIENTE', etiqueta: 'Pendientes' },
  { valor: 'ABONADA', etiqueta: 'Abonadas' },
  { valor: 'VENCIDA', etiqueta: 'Vencidas' },
  { valor: 'PAGADA', etiqueta: 'Pagadas' },
  { valor: 'ANULADA', etiqueta: 'Anuladas' },
]

/**
 * Qué se le pide al servidor para cada filtro (sin cambiar la API): «Todas» y «Anuladas» se filtran allá y se
 * paginan allá; las demás se piden de una vez (con saldo, o vigentes) y se filtran aquí.
 */
export function consultaDeFiltro(filtro: FiltroEstado): {
  estado: 'EMITIDO' | 'ANULADO'
  con_saldo: 'true' | ''
  enCliente: boolean
} {
  if (filtro === 'ANULADA') return { estado: 'ANULADO', con_saldo: '', enCliente: false }
  if (filtro === 'TODAS') return { estado: 'EMITIDO', con_saldo: '', enCliente: false }
  if (filtro === 'PAGADA') return { estado: 'EMITIDO', con_saldo: '', enCliente: true }
  return { estado: 'EMITIDO', con_saldo: 'true', enCliente: true }
}

/** Para el filtro hecho aquí, cuántas facturas se piden de una vez. */
export const MAXIMO_EN_CLIENTE = 200
