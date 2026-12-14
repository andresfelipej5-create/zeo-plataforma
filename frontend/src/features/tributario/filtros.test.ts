import { leerPeriodo, rangoDe, textoRango } from './filtros'
import { diasHasta, textoDias, textoTarifa, textoVariacion } from './textos'

const HOY = new Date(2026, 11, 11) // 11 de diciembre de 2026

describe('rangoDe', () => {
  it('arma cada periodo contado desde hoy; los periodos en curso terminan hoy', () => {
    expect(rangoDe('este_mes', HOY)).toEqual({ desde: '2026-12-01', hasta: '2026-12-11' })
    expect(rangoDe('mes_anterior', HOY)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' })
    expect(rangoDe('ultimos_3', HOY)).toEqual({ desde: '2026-10-01', hasta: '2026-12-11' })
    expect(rangoDe('ultimos_6', HOY)).toEqual({ desde: '2026-07-01', hasta: '2026-12-11' })
    expect(rangoDe('anio', HOY)).toEqual({ desde: '2026-01-01', hasta: '2026-12-11' })
    expect(rangoDe('anio_anterior', HOY)).toEqual({ desde: '2025-01-01', hasta: '2025-12-31' })
    expect(rangoDe('bimestre', HOY)).toEqual({ desde: '2026-11-01', hasta: '2026-12-11' })
    expect(rangoDe('cuatrimestre', HOY)).toEqual({ desde: '2026-09-01', hasta: '2026-12-11' })
  })

  it('el mes anterior de enero es diciembre del año pasado', () => {
    expect(rangoDe('mes_anterior', new Date(2026, 0, 15))).toEqual({ desde: '2025-12-01', hasta: '2025-12-31' })
    expect(rangoDe('bimestre', new Date(2026, 0, 15))).toEqual({ desde: '2026-01-01', hasta: '2026-01-15' })
  })
})

describe('leerPeriodo', () => {
  it('sin nada en la URL es «Este mes»', () => {
    expect(leerPeriodo(new URLSearchParams(''), HOY)).toEqual({ preset: 'este_mes', desde: '2026-12-01', hasta: '2026-12-11' })
  })
  it('respeta un rango válido y descarta uno al revés o mal escrito', () => {
    expect(leerPeriodo(new URLSearchParams('periodo=rango&desde=2026-02-01&hasta=2026-03-31'), HOY)).toEqual({
      preset: 'rango',
      desde: '2026-02-01',
      hasta: '2026-03-31',
    })
    expect(leerPeriodo(new URLSearchParams('periodo=rango&desde=2026-05-01&hasta=2026-03-31'), HOY).desde).toBe('2026-12-01')
    expect(leerPeriodo(new URLSearchParams('periodo=inventado'), HOY).preset).toBe('este_mes')
  })
})

describe('textos', () => {
  it('formatea rango, variación, tarifa y días', () => {
    expect(textoRango({ desde: '2026-01-01', hasta: '2026-12-11' })).toBe('1 ene – 11 dic 2026')
    expect(textoRango({ desde: '2025-11-01', hasta: '2026-02-28' })).toBe('1 nov 2025 – 28 feb 2026')
    expect(textoVariacion('12.5')).toBe('+12,5 %')
    expect(textoVariacion('-3.0')).toBe('−3 %')
    expect(textoVariacion(null)).toBeNull()
    expect(textoTarifa('0.0400')).toBe('4 %')
    expect(textoTarifa(null)).toBe('—')
    expect(diasHasta('2026-12-15', '2026-12-11')).toBe(4)
    expect(textoDias(-1)).toBe('venció ayer')
    expect(textoDias(0)).toBe('vence hoy')
    expect(textoDias(4)).toBe('vence en 4 días')
  })
})
