import type { DiaAgendado } from '../proyectos/types'
import { fechaLarga, horaHablada, resumirAgenda, saludo, sumarDias, textoParaEscuchar } from './mensajes'

function dia(fecha: string, extra: Partial<DiaAgendado> = {}): DiaAgendado {
  return {
    id: Math.random(),
    proyecto: 1,
    proyecto_cliente: 'RIO',
    proyecto_referencia: 'MARCA',
    proyecto_descripcion: 'Fotos de producto',
    proyecto_estado: 'PROGRAMADO',
    proyecto_estado_nombre: 'Programado',
    empresa_codigo: 'ZEO',
    fecha,
    hora_inicio: null,
    hora_fin: null,
    descripcion: '',
    lugar: '',
    notas: '',
    activo: true,
    ...extra,
  }
}

describe('saludo y fechas', () => {
  it('saluda según la hora', () => {
    expect(saludo(8, 'Ana')).toBe('Buenos días, Ana')
    expect(saludo(15, 'Ana')).toBe('Buenas tardes, Ana')
    expect(saludo(20, '')).toBe('Buenas noches')
  })
  it('dice la fecha y la hora como se hablan', () => {
    expect(fechaLarga('2026-12-07')).toBe('lunes 7 de diciembre')
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(horaHablada('08:00:00')).toBe('8:00 a. m.')
    expect(horaHablada('14:30:00')).toBe('2:30 p. m.')
    expect(horaHablada('12:00:00')).toBe('12:00 p. m.')
  })
})

describe('resumirAgenda', () => {
  it('separa hoy, mañana y los próximos días y lo dice en frases', () => {
    const resumen = resumirAgenda({
      hoy: '2026-12-07',
      dias: [
        dia('2026-12-07', { descripcion: 'Rodaje', hora_inicio: '08:00:00' }),
        dia('2026-12-08', { proyecto_cliente: 'FUSION', proyecto_referencia: '' }),
        dia('2026-12-10'),
      ],
      sin_agendar: 2,
    })
    expect(resumen.hoy).toHaveLength(1)
    expect(resumen.manana).toHaveLength(1)
    expect(resumen.proximos).toHaveLength(1)
    expect(resumen.frases).toEqual([
      'Hoy tienes 1 trabajo: RIO · MARCA, rodaje, a las 8:00 a. m.',
      'Mañana tienes 1 trabajo: FUSION.',
      'En los próximos días hay 1 trabajo más en el calendario.',
      'Hay 2 proyectos que todavía no tienen día en el calendario: agéndalos para no olvidarlos.',
    ])
  })

  it('sin trabajos también lo dice', () => {
    const texto = textoParaEscuchar('Ana', 9, { hoy: '2026-12-07', dias: [], sin_agendar: 0 })
    expect(texto).toBe(
      'Buenos días, Ana. Hoy es lunes 7 de diciembre. Hoy no tienes trabajos agendados. Mañana no hay trabajos agendados.',
    )
  })
})
