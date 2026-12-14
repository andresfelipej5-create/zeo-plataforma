import { diasDeLaSemana, leerFecha, leerMes, moverMes, semanasDelMes, sumarDias, textoDia, textoSemana } from './mes'

describe('semana y día (T-62)', () => {
  it('la semana va de lunes a domingo, aunque cruce de mes o de año', () => {
    expect(diasDeLaSemana('2026-09-16')).toEqual([
      '2026-09-14',
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
      '2026-09-18',
      '2026-09-19',
      '2026-09-20',
    ])
    expect(diasDeLaSemana('2026-12-31')[0]).toBe('2026-12-28')
    expect(diasDeLaSemana('2026-12-31')[6]).toBe('2027-01-03')
  })
  it('suma días y lee fechas válidas', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28')
    expect(leerFecha('2026-02-30')).toBeNull()
    expect(leerFecha('2026-09-15')).toBe('2026-09-15')
  })
  it('títulos en palabras', () => {
    expect(textoDia('2026-09-15')).toBe('Martes 15 de septiembre de 2026')
    expect(textoSemana('2026-09-16')).toBe('14 – 20 de septiembre de 2026')
    expect(textoSemana('2026-12-31')).toBe('28 de diciembre de 2026 – 3 de enero de 2027')
  })
})

describe('semanasDelMes', () => {
  it('septiembre 2026 empieza en martes: arranca el lunes 31 de agosto y termina el domingo 4 de octubre', () => {
    const semanas = semanasDelMes(2026, 9)
    expect(semanas).toHaveLength(5)
    expect(semanas[0][0]).toEqual({ fecha: '2026-08-31', dia: 31, delMes: false })
    expect(semanas[0][1]).toEqual({ fecha: '2026-09-01', dia: 1, delMes: true })
    expect(semanas[4][6]).toEqual({ fecha: '2026-10-04', dia: 4, delMes: false })
    expect(semanas.every((s) => s.length === 7)).toBe(true)
  })
  it('un mes que empieza en lunes no trae días del mes anterior', () => {
    expect(semanasDelMes(2026, 6)[0][0]).toEqual({ fecha: '2026-06-01', dia: 1, delMes: true })
  })
})

describe('leerMes y moverMes', () => {
  it('lee el mes de la dirección o usa el de hoy', () => {
    expect(leerMes('2026-09')).toEqual({ anio: 2026, mes: 9 })
    expect(leerMes('2026-13', new Date(2026, 11, 7))).toEqual({ anio: 2026, mes: 12 })
    expect(leerMes(null, new Date(2026, 0, 15))).toEqual({ anio: 2026, mes: 1 })
  })
  it('pasa de año al moverse', () => {
    expect(moverMes(2026, 1, -1)).toBe('2025-12')
    expect(moverMes(2026, 12, 1)).toBe('2027-01')
  })
})
