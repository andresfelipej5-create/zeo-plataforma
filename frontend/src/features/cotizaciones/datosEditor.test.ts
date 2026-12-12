import { sinCerosDecimales } from './datosEditor'

describe('sinCerosDecimales', () => {
  it('muestra las cantidades y los días como los escribe una persona', () => {
    expect(sinCerosDecimales('10.00')).toBe('10')
    expect(sinCerosDecimales('100.00')).toBe('100')
    expect(sinCerosDecimales('0.00')).toBe('0')
    expect(sinCerosDecimales('1.50')).toBe('1.5')
    expect(sinCerosDecimales('2.25')).toBe('2.25')
  })

  it('deja igual lo que no es un decimal con ceros de sobra', () => {
    expect(sinCerosDecimales('3')).toBe('3')
    expect(sinCerosDecimales('')).toBe('')
    expect(sinCerosDecimales('abc')).toBe('abc')
  })
})
