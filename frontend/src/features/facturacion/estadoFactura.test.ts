import { consultaDeFiltro, estadoFactura, porcentajeCobrado, textoVencimiento } from './estadoFactura'

const base = { estado: 'EMITIDO' as const, estado_pago: 'AL_DIA' as const, saldo: '100.00', recibido: '0.00', retenido: '0.00' }

describe('estado de la factura (T-64)', () => {
  it('pendiente, abonada, vencida, pagada y anulada', () => {
    expect(estadoFactura(base)).toBe('PENDIENTE')
    expect(estadoFactura({ ...base, recibido: '40.00', saldo: '60.00' })).toBe('ABONADA')
    // Solo retenciones también cuenta como abono.
    expect(estadoFactura({ ...base, retenido: '4.00', saldo: '96.00' })).toBe('ABONADA')
    // Vencida manda sobre abonada.
    expect(estadoFactura({ ...base, estado_pago: 'VENCIDO', recibido: '40.00', saldo: '60.00' })).toBe('VENCIDA')
    expect(estadoFactura({ ...base, estado_pago: 'PAGADO', recibido: '100.00', saldo: '0.00' })).toBe('PAGADA')
    expect(estadoFactura({ ...base, estado: 'ANULADO', estado_pago: 'ANULADO' })).toBe('ANULADA')
  })

  it('porcentaje cobrado, con dinero y retenciones', () => {
    expect(porcentajeCobrado({ total: '1190000.00', recibido: '0.00', retenido: '0.00' })).toBe(0)
    expect(porcentajeCobrado({ total: '1000.00', recibido: '450.00', retenido: '50.00' })).toBe(50)
    expect(porcentajeCobrado({ total: '0.00', recibido: '0.00', retenido: '0.00' })).toBe(0)
    expect(porcentajeCobrado({ total: '100.00', recibido: '150.00', retenido: '0.00' })).toBe(100)
  })

  it('texto de vencimiento solo si falta algo', () => {
    expect(textoVencimiento({ dias: 12, estado_pago: 'VENCIDO' }, 'VENCIDA')).toBe('Venció hace 12 días')
    expect(textoVencimiento({ dias: -3, estado_pago: 'POR_VENCER' }, 'ABONADA')).toBe('Vence en 3 días')
    expect(textoVencimiento({ dias: 5, estado_pago: 'PAGADO' }, 'PAGADA')).toBe('')
  })

  it('cada filtro pide al servidor lo que ya sabe filtrar (sin cambiar la API)', () => {
    expect(consultaDeFiltro('TODAS')).toEqual({ estado: 'EMITIDO', con_saldo: '', enCliente: false })
    expect(consultaDeFiltro('ANULADA')).toEqual({ estado: 'ANULADO', con_saldo: '', enCliente: false })
    expect(consultaDeFiltro('VENCIDA')).toEqual({ estado: 'EMITIDO', con_saldo: 'true', enCliente: true })
    expect(consultaDeFiltro('PAGADA')).toEqual({ estado: 'EMITIDO', con_saldo: '', enCliente: true })
  })
})
