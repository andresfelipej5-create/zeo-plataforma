import { sumarDecimales } from '../../lib/dinero'
import type { EstadoObligacion, Obligacion } from '../cartera/types'
import type { CuentaPorCobrar } from './types'

/** Una factura con saldo en el formato común de cartera (para reusar el panel de movimientos). */
export function aObligacion(d: CuentaPorCobrar): Obligacion {
  const estado: EstadoObligacion = d.estado_pago === 'ANULADO' ? 'PAGADO' : d.estado_pago
  return {
    lado: 'COBRAR',
    id: d.id,
    empresa: d.empresa_codigo,
    documento: d.numero,
    descripcion: d.proyecto_descripcion,
    tercero: d.cliente,
    tercero_nombre: d.cliente_nombre,
    proyecto: d.proyecto,
    proyecto_referencia: d.proyecto_referencia,
    fecha: d.fecha_emision,
    vencimiento: d.fecha_vencimiento,
    total: d.total,
    pagado: sumarDecimales([d.recibido, d.retenido]),
    saldo: d.saldo,
    estado,
    dias: d.dias,
    rango: d.rango,
    antiguedad: 0,
  }
}
