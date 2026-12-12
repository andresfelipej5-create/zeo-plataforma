import { aCentavos, signoDecimal } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import type { Lado, ResumenCartera, Totales } from './types'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Un lado de la cartera dicho en una frase («la plataforma le habla»). */
export function fraseLado(lado: Lado, t: Totales, diasPorVencer: number): string {
  if (aCentavos(t.saldo) === 0n) {
    return lado === 'COBRAR' ? 'Nadie le debe nada con estos filtros.' : 'No se le debe nada a ningún proveedor con estos filtros.'
  }
  const partes =
    lado === 'COBRAR'
      ? [`Le deben ${formatoPesos(t.saldo)}: ${plural(t.cantidad, 'factura', 'facturas')} de ${plural(t.terceros, 'cliente', 'clientes')}.`]
      : [`Usted debe ${formatoPesos(t.saldo)} a ${plural(t.terceros, 'proveedor', 'proveedores')}.`]
  if (aCentavos(t.vencido) > 0n) {
    partes.push(
      lado === 'COBRAR'
        ? `${formatoPesos(t.vencido)} ya están vencidos: conviene llamar a esos clientes.`
        : `${formatoPesos(t.vencido)} ya están vencidos: empiece por ahí.`,
    )
  } else if (aCentavos(t.por_vencer) > 0n) {
    partes.push(`${formatoPesos(t.por_vencer)} vencen en los próximos ${diasPorVencer} días.`)
  } else {
    partes.push('Nada está vencido.')
  }
  return partes.join(' ')
}

/** El panorama completo en una frase: lo que entra, lo que sale y lo que viene. */
export function fraseResumen(r: ResumenCartera): string {
  const cobrar = r.cobrar.totales
  const pagar = r.pagar.totales
  const partes = [`Le deben ${formatoPesos(cobrar.saldo)} y usted debe ${formatoPesos(pagar.saldo)}.`]
  const p = r.proyeccion
  if (aCentavos(p.entra) > 0n || aCentavos(p.sale) > 0n) {
    partes.push(
      signoDecimal(p.neto) >= 0
        ? `En los próximos ${p.dias} días deberían entrar ${formatoPesos(p.entra)} y salir ${formatoPesos(p.sale)}.`
        : `Ojo: en los próximos ${p.dias} días vence más por pagar (${formatoPesos(p.sale)}) que por cobrar (${formatoPesos(p.entra)}).`,
    )
  }
  return partes.join(' ')
}
