import { rangoPeriodo } from './periodos'

const HOY = new Date(2026, 0, 15) // 15 de enero de 2026

describe('rangoPeriodo', () => {
  it('este mes y mes pasado (cruzando el año)', () => {
    expect(rangoPeriodo('este-mes', HOY)).toEqual({ desde: '2026-01-01', hasta: '2026-01-31' })
    expect(rangoPeriodo('mes-pasado', HOY)).toEqual({ desde: '2025-12-01', hasta: '2025-12-31' })
  })
  it('últimos 3 meses incluye el actual', () => {
    expect(rangoPeriodo('ultimos-3-meses', HOY)).toEqual({ desde: '2025-11-01', hasta: '2026-01-31' })
  })
  it('años y febrero bisiesto', () => {
    expect(rangoPeriodo('este-anio', HOY)).toEqual({ desde: '2026-01-01', hasta: '2026-12-31' })
    expect(rangoPeriodo('anio-pasado', HOY)).toEqual({ desde: '2025-01-01', hasta: '2025-12-31' })
    expect(rangoPeriodo('este-mes', new Date(2028, 1, 10))).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' })
  })
  it('todo y rango no fijan fechas', () => {
    expect(rangoPeriodo('todo', HOY)).toEqual({})
    expect(rangoPeriodo('rango', HOY)).toEqual({})
  })
})
