import { fraseResumen } from './frases'
import type { ResumenCartera, Totales } from './types'

const totales = (saldo: string): Totales => ({
  saldo,
  total: saldo,
  pagado: '0.00',
  vencido: '0.00',
  por_vencer: '0.00',
  al_dia: saldo,
  sin_fecha: '0.00',
  cantidad: 1,
  vencidos: 0,
  terceros: 1,
})

function resumen(entra: string, sale: string, neto: string): ResumenCartera {
  return {
    hoy: '2026-12-11',
    dias_por_vencer: 7,
    cobrar: { totales: totales(entra), edades: [], top: [] },
    pagar: { totales: totales(sale), edades: [], top: [] },
    neto,
    flujo: [],
    proyeccion: { dias: 30, entra, sale, neto },
    alertas: [],
  }
}

describe('fraseResumen', () => {
  it('avisa cuando en los próximos días sale más de lo que entra (neto negativo)', () => {
    expect(fraseResumen(resumen('100000.00', '400000.00', '-300000.00'))).toContain('Ojo: en los próximos 30 días vence más por pagar')
  })

  it('si entra más de lo que sale, lo dice sin alarma', () => {
    expect(fraseResumen(resumen('400000.00', '100000.00', '300000.00'))).toContain('deberían entrar')
  })
})