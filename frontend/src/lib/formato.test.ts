import { formatoFecha, formatoMesCorto, formatoPesos, formatoPesosCorto } from './formato'

describe('formatoPesosCorto', () => {
  it('abrevia millones y miles para los gráficos', () => {
    expect(formatoPesosCorto(1_250_000)).toBe('$1,3 M')
    expect(formatoPesosCorto(350_000)).toBe('$350 mil')
    expect(formatoPesosCorto(900)).toBe('$900')
    expect(formatoPesosCorto(-2_000_000)).toBe('-$2 M')
  })
  it('nombra el mes', () => {
    expect(formatoMesCorto('2026-09-01')).toMatch(/sep/)
  })
})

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
