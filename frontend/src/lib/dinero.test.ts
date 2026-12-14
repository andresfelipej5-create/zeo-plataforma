import {
  aCentavos,
  decimalAEntrada,
  entradaADecimal,
  limpiarEntradaDinero,
  limpiarNumero,
  restarDecimales,
  signoDecimal,
  sumarDecimales,
} from './dinero'

describe('restarDecimales y aCentavos', () => {
  it('resta en centavos exactos, también si queda negativo', () => {
    expect(restarDecimales('500000.00', '200000.50')).toBe('299999.50')
    expect(restarDecimales('0.30', '0.10')).toBe('0.20')
    expect(restarDecimales('100', '150.25')).toBe('-50.25')
    expect(restarDecimales('1.00', '1')).toBe('0.00')
  })
  it('vacíos cuentan como cero', () => {
    expect(aCentavos('')).toBe(0n)
    expect(aCentavos('12.3')).toBe(1230n)
  })
})

describe('sumarDecimales', () => {
  it('suma en centavos exactos, sin errores de float', () => {
    expect(sumarDecimales(['700000.00', '300000.00'])).toBe('1000000.00')
    expect(sumarDecimales(['0.10', '0.20'])).toBe('0.30')
    expect(sumarDecimales(['5', '0.5'])).toBe('5.50')
  })
  it('vacíos o inválidos cuentan como cero', () => {
    expect(sumarDecimales([])).toBe('0.00')
    expect(sumarDecimales(['', null, 'abc', '1.00'])).toBe('1.00')
  })
})

describe('limpiarNumero', () => {
  it('acepta coma o punto y entrega punto decimal', () => {
    expect(limpiarNumero('1,5')).toBe('1.5')
    expect(limpiarNumero('2.25')).toBe('2.25')
  })
  it('quita letras, deja un solo separador y máximo 2 decimales', () => {
    expect(limpiarNumero('3 días')).toBe('3')
    expect(limpiarNumero('1,2,345')).toBe('1.23')
    expect(limpiarNumero('')).toBe('')
  })
})

describe('limpiarEntradaDinero', () => {
  it('agrupa miles con punto', () => {
    expect(limpiarEntradaDinero('1234567')).toBe('1.234.567')
  })
  it('ignora letras, signos y el símbolo de pesos', () => {
    expect(limpiarEntradaDinero('$ 1.234a567-')).toBe('1.234.567')
  })
  it('acepta coma decimal con máximo dos decimales', () => {
    expect(limpiarEntradaDinero('42938,705')).toBe('42.938,70')
    expect(limpiarEntradaDinero('100,')).toBe('100,')
  })
  it('quita ceros a la izquierda', () => {
    expect(limpiarEntradaDinero('000450')).toBe('450')
    expect(limpiarEntradaDinero(',5')).toBe('0,5')
  })
  it('vacío queda vacío', () => {
    expect(limpiarEntradaDinero('')).toBe('')
  })
})

describe('entradaADecimal', () => {
  it('convierte a texto decimal con dos decimales', () => {
    expect(entradaADecimal('1.234.567')).toBe('1234567.00')
    expect(entradaADecimal('42.938,7')).toBe('42938.70')
    expect(entradaADecimal('')).toBe('')
  })
})

describe('decimalAEntrada', () => {
  it('muestra el valor de la API en formato colombiano', () => {
    expect(decimalAEntrada('1234567.00')).toBe('1.234.567')
    expect(decimalAEntrada('42938.70')).toBe('42.938,70')
    expect(decimalAEntrada('0.00')).toBe('0')
  })
  it('valor vacío o inválido queda vacío', () => {
    expect(decimalAEntrada('')).toBe('')
    expect(decimalAEntrada(null)).toBe('')
    expect(decimalAEntrada('abc')).toBe('')
  })
})


describe('signoDecimal', () => {
  it('distingue positivo, cero y negativo (aCentavos no ve el signo)', () => {
    expect(signoDecimal('1500.00')).toBe(1)
    expect(signoDecimal('0.00')).toBe(0)
    expect(signoDecimal('-0.00')).toBe(0)
    expect(signoDecimal('')).toBe(0)
    expect(signoDecimal('-250000.50')).toBe(-1)
    expect(aCentavos('-250000.50')).toBe(0n)
  })
})