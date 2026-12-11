import { describe, expect, it } from 'vitest'
import { domingoDePascua, festivosDelAnio, festivosEntre, nombreFestivo } from './festivos'

const fechas = (anio: number) => festivosDelAnio(anio).map((f) => f.fecha)

describe('festivos de Colombia (T-62)', () => {
  it('calcula el domingo de Pascua', () => {
    expect(domingoDePascua(2025).toISOString().slice(0, 10)).toBe('2025-04-20')
    expect(domingoDePascua(2026).toISOString().slice(0, 10)).toBe('2026-04-05')
    expect(domingoDePascua(2027).toISOString().slice(0, 10)).toBe('2027-03-28')
  })

  it('2025: 18 festivos; San Pedro y el Sagrado Corazón caen el mismo lunes 30 de junio', () => {
    expect(fechas(2025)).toEqual([
      '2025-01-01', // Año Nuevo
      '2025-01-06', // Reyes (ya es lunes)
      '2025-03-24', // San José (19 mar, miércoles)
      '2025-04-17', // Jueves Santo
      '2025-04-18', // Viernes Santo
      '2025-05-01', // Trabajo
      '2025-06-02', // Ascensión
      '2025-06-23', // Corpus Christi
      '2025-06-30', // Sagrado Corazón
      '2025-06-30', // San Pedro y San Pablo (29 jun, domingo)
      '2025-07-20', // Independencia (fijo, aunque sea domingo)
      '2025-08-07', // Boyacá
      '2025-08-18', // Asunción (15 ago, viernes)
      '2025-10-13', // Raza (12 oct, domingo)
      '2025-11-03', // Todos los Santos (1 nov, sábado)
      '2025-11-17', // Cartagena (11 nov, martes)
      '2025-12-08', // Inmaculada
      '2025-12-25', // Navidad
    ])
    expect(nombreFestivo('2025-06-30')).toBe('Sagrado Corazón de Jesús y San Pedro y San Pablo')
  })

  it('2026', () => {
    expect(fechas(2026)).toEqual([
      '2026-01-01',
      '2026-01-12', // Reyes (6 ene, martes)
      '2026-03-23', // San José (19 mar, jueves)
      '2026-04-02', // Jueves Santo
      '2026-04-03', // Viernes Santo
      '2026-05-01',
      '2026-05-18', // Ascensión
      '2026-06-08', // Corpus Christi
      '2026-06-15', // Sagrado Corazón
      '2026-06-29', // San Pedro (ya es lunes)
      '2026-07-20',
      '2026-08-07',
      '2026-08-17', // Asunción (15 ago, sábado)
      '2026-10-12', // Raza (ya es lunes)
      '2026-11-02', // Todos los Santos (1 nov, domingo)
      '2026-11-16', // Cartagena (11 nov, miércoles)
      '2026-12-08',
      '2026-12-25',
    ])
  })

  it('2027', () => {
    expect(fechas(2027)).toEqual([
      '2027-01-01',
      '2027-01-11', // Reyes (6 ene, miércoles)
      '2027-03-22', // San José (19 mar, viernes)
      '2027-03-25', // Jueves Santo
      '2027-03-26', // Viernes Santo
      '2027-05-01', // Trabajo (sábado: es fijo)
      '2027-05-10', // Ascensión
      '2027-05-31', // Corpus Christi
      '2027-06-07', // Sagrado Corazón
      '2027-07-05', // San Pedro (29 jun, martes)
      '2027-07-20',
      '2027-08-07',
      '2027-08-16', // Asunción (15 ago, domingo)
      '2027-10-18', // Raza (12 oct, martes)
      '2027-11-01', // Todos los Santos (ya es lunes)
      '2027-11-15', // Cartagena (11 nov, jueves)
      '2027-12-08',
      '2027-12-25',
    ])
  })

  it('los trasladados y los de Pascua (menos Jueves y Viernes Santo) siempre caen en lunes, en cualquier año', () => {
    const trasladables = new Set([
      'Día de los Reyes Magos',
      'Día de San José',
      'Ascensión del Señor',
      'Corpus Christi',
      'Sagrado Corazón de Jesús',
      'San Pedro y San Pablo',
      'Asunción de la Virgen',
      'Día de la Raza',
      'Todos los Santos',
      'Independencia de Cartagena',
    ])
    for (let anio = 2000; anio <= 2060; anio++) {
      const lista = festivosDelAnio(anio)
      expect(lista).toHaveLength(18)
      for (const f of lista.filter((x) => trasladables.has(x.nombre))) {
        expect(new Date(`${f.fecha}T00:00:00Z`).getUTCDay(), `${f.nombre} ${f.fecha}`).toBe(1)
      }
    }
  })

  it('nombreFestivo y festivosEntre', () => {
    expect(nombreFestivo('2026-07-20')).toBe('Día de la Independencia')
    expect(nombreFestivo('2026-07-21')).toBeNull()
    const diciembre = festivosEntre('2026-11-30', '2027-01-03')
    expect([...diciembre.keys()]).toEqual(['2026-12-08', '2026-12-25', '2027-01-01'])
    expect(diciembre.get('2027-01-01')).toBe('Año Nuevo')
  })
})
