import { facturadoAlTrabajo } from './types'

const fila = (proyecto: number, valor: string) => ({ proyecto, valor, proyecto_referencia: '', proyecto_descripcion: '' })

describe('facturadoAlTrabajo (D-26)', () => {
  it('sin reparto, todo el subtotal es del trabajo', () => {
    expect(facturadoAlTrabajo({ subtotal: '1000.00', reparto: [] }, 1)).toBe('1000.00')
  })

  it('en una factura consolidada cuenta solo la parte del trabajo', () => {
    const doc = { subtotal: '1000.00', reparto: [fila(1, '600.00'), fila(2, '400.00')] }
    expect(facturadoAlTrabajo(doc, 1)).toBe('600.00')
    expect(facturadoAlTrabajo(doc, 2)).toBe('400.00')
    expect(facturadoAlTrabajo(doc, 3)).toBe('0.00')
  })
})
