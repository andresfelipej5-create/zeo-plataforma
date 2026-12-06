import { formatoFecha, formatoPesos } from './formato'

describe('formatoPesos', () => {
  it('formatea pesos colombianos sin decimales', () => {
    expect(formatoPesos('1234567.89').replace(/\s/g, ' ')).toMatch(/1\.234\.568/)
  })
  it('muestra guion si no hay valor', () => {
    expect(formatoPesos(null)).toBe('—')
    expect(formatoPesos('abc')).toBe('—')
  })
})

describe('formatoFecha', () => {
  it('formatea fechas ISO sin correr el día por zona horaria', () => {
    expect(formatoFecha('2026-03-01')).toMatch(/01/)
  })
  it('muestra guion si no hay fecha', () => {
    expect(formatoFecha(undefined)).toBe('—')
  })
})
