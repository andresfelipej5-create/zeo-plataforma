import { escalaBonita, porcentaje } from '../../components/graficos/escala'
import { conFiltros, filtrosActivos, leerFiltros, rangoPeriodo } from './filtros'
import { fraseLado } from './frases'
import { textoDias, type Totales } from './types'

describe('rangoPeriodo', () => {
  it('calcula el periodo desde hoy', () => {
    expect(rangoPeriodo('mes', '2026-12-07')).toEqual(['2026-12-01', '2026-12-07'])
    expect(rangoPeriodo('trimestre', '2026-02-10')).toEqual(['2025-12-01', '2026-02-10'])
    expect(rangoPeriodo('anio', '2026-12-07')).toEqual(['2026-01-01', '2026-12-07'])
    expect(rangoPeriodo('todo', '2026-12-07')).toEqual(['', ''])
  })
})

describe('leerFiltros', () => {
  it('lee la URL e ignora valores inválidos', () => {
    const f = leerFiltros(new URLSearchParams('periodo=mes&estado=RARO&rango=1_30&orden=antiguedad&tercero=4&tercero_nombre=RIO'), '2026-12-07')
    expect(f).toMatchObject({
      periodo: 'mes',
      desde: '2026-12-01',
      estado: '',
      rango: '1_30',
      orden: 'antiguedad',
      tercero: 4,
      terceroNombre: 'RIO',
    })
    expect(filtrosActivos(f)).toBe(3)
  })
  it('fechas elegidas a mano', () => {
    const f = leerFiltros(new URLSearchParams('periodo=personalizado&desde=2026-01-01&hasta=2026-03-31'), '2026-12-07')
    expect([f.desde, f.hasta]).toEqual(['2026-01-01', '2026-03-31'])
  })
  it('conFiltros cambia algunos y quita los vacíos sin tocar la vista', () => {
    const p = conFiltros(new URLSearchParams('vista=cobrar&estado=VENCIDO'), { estado: null, rango: 'MAS_90' })
    expect(p.toString()).toBe('vista=cobrar&rango=MAS_90')
  })
})

describe('textos', () => {
  it('días de mora en palabras', () => {
    expect(textoDias(12, 'VENCIDO')).toBe('Venció hace 12 días')
    expect(textoDias(0, 'POR_VENCER')).toBe('Vence hoy')
    expect(textoDias(-5, 'POR_VENCER')).toBe('Vence en 5 días')
    expect(textoDias(null, 'SIN_FECHA')).toBe('Sin fecha acordada')
  })
  it('frase de lo que le deben', () => {
    const t: Totales = {
      saldo: '1500000.00',
      total: '0',
      pagado: '0',
      vencido: '500000.00',
      por_vencer: '0.00',
      al_dia: '1000000.00',
      sin_fecha: '0.00',
      cantidad: 3,
      vencidos: 1,
      terceros: 2,
    }
    expect(fraseLado('COBRAR', t, 7)).toMatch(/^Le deben \$\s?1\.500\.000: 3 facturas de 2 clientes\. \$\s?500\.000 ya están vencidos/)
  })
})

describe('escala de los gráficos', () => {
  it('redondea el tope del eje', () => {
    expect(escalaBonita(1_190_000)).toEqual({ tope: 1_200_000, marcas: [0, 300_000, 600_000, 900_000, 1_200_000] })
    expect(escalaBonita(0).tope).toBe(0)
    expect(porcentaje(1, 3)).toBe(33)
    expect(porcentaje(5, 0)).toBe(0)
  })
})
