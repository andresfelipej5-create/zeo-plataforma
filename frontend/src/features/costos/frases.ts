import { aCentavos } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import type { CuentasPorPagar } from './types'

/**
 * La deuda con proveedores dicha en una frase («la plataforma le habla»):
 * "Usted le debe $1.200.000 a 3 proveedores. $200.000 ya están vencidos: empiece por ahí."
 */
export function fraseDeuda(d: Pick<CuentasPorPagar, 'saldo' | 'vencido' | 'por_vencer' | 'proveedores'>): string {
  if (aCentavos(d.saldo) === 0n) return 'Está al día: no se le debe nada a ningún proveedor.'
  const n = d.proveedores.length
  const partes = [`Usted le debe ${formatoPesos(d.saldo)} a ${n === 1 ? '1 proveedor' : `${n} proveedores`}.`]
  if (aCentavos(d.vencido) > 0n) partes.push(`${formatoPesos(d.vencido)} ya están vencidos: empiece por ahí.`)
  else if (aCentavos(d.por_vencer) > 0n) partes.push(`${formatoPesos(d.por_vencer)} vencen en los próximos días.`)
  else partes.push('Nada está vencido.')
  return partes.join(' ')
}
