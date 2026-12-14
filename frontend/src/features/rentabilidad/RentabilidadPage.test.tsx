import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { RentabilidadPage } from './RentabilidadPage'
import { leerFiltros } from './filtros'

const VER = ['proyectos.view_proyecto', 'costos.view_costoproyecto']

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: { id: 1, username: 'mama', first_name: '', last_name: '', email: '', roles: [], permisos, is_superuser: false },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

const grupo = (clave: string, nombre: string, valor: string, costos: string, margen: string, porcentaje: string) => ({
  clave,
  nombre,
  cantidad: 1,
  valor,
  costos,
  margen,
  porcentaje,
  con_perdida: Number(margen) < 0 ? 1 : 0,
  sin_costos: 0,
  incompletos: 0,
})

const fila = (id: number, cliente: string, mes: number, valor: string, costos: string, margen: string, porcentaje: string) => ({
  id,
  empresa: 'ZEO',
  cliente: id,
  cliente_nombre: cliente,
  referencia: `REF ${id}`,
  descripcion: 'Fotos',
  anio: 2026,
  mes,
  estado: 'REALIZADO',
  completo: true,
  valor,
  costos,
  margen,
  porcentaje,
  sin_costos: false,
})

const DATOS = {
  totales: {
    cantidad: 2,
    valor: '1200000.00',
    costos: '650000.00',
    margen: '550000.00',
    porcentaje: '45.80',
    con_perdida: 1,
    sin_costos: 0,
    incompletos: 0,
  },
  por_mes: [
    grupo('2026-09', '2026-09', '1000000.00', '400000.00', '600000.00', '60.00'),
    grupo('2026-10', '2026-10', '200000.00', '250000.00', '-50000.00', '-25.00'),
  ],
  por_cliente: [
    grupo('1', 'CLIENTE UNO', '1000000.00', '400000.00', '600000.00', '60.00'),
    grupo('2', 'CLIENTE DOS', '200000.00', '250000.00', '-50000.00', '-25.00'),
  ],
  por_empresa: [grupo('ZEO', 'ZEO', '1200000.00', '650000.00', '550000.00', '45.80')],
  por_concepto: [{ clave: 2, nombre: 'Asistencia', costos: '650000.00' }],
  proyectos: [
    fila(1, 'CLIENTE UNO', 9, '1000000.00', '400000.00', '600000.00', '60.00'),
    fila(2, 'CLIENTE DOS', 10, '200000.00', '250000.00', '-50000.00', '-25.00'),
  ],
}

function montar(permisos = VER) {
  const pedidos: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      pedidos.push(url)
      return new Response(JSON.stringify(DATOS), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }),
  )
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth(permisos)}>
        <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: () => {} }}>
          <MemoryRouter initialEntries={['/rentabilidad']}>
            <RentabilidadPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

test('muestra lo vendido, la ganancia, la pérdida y filtra por cliente al tocarlo', async () => {
  const pedidos = montar()
  expect(await screen.findByText(/los 2 trabajos dejaron/)).toBeInTheDocument()
  expect(pedidos[0]).toContain(`anio=${new Date().getFullYear()}`)
  const ganancia = screen.getByRole('region', { name: 'Ganancia' })
  expect(within(ganancia).getByText(/550\.000/)).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Trabajos con pérdida' })).getByText('1')).toBeInTheDocument()
  expect(screen.getByRole('table', { name: 'Rentabilidad de cada trabajo' })).toBeInTheDocument()

  await userEvent.click(within(screen.getByRole('list', { name: 'Ganancia por cliente' })).getByRole('button', { name: /CLIENTE DOS/ }))
  expect(await screen.findByRole('button', { name: 'Quitar filtro: CLIENTE DOS' })).toBeInTheDocument()
  expect(pedidos.at(-1)).toContain('cliente=2')
})

test('sin permiso de costos no consulta', async () => {
  const pedidos = montar(['proyectos.view_proyecto'])
  expect(screen.getByText(/necesitas permiso/)).toBeInTheDocument()
  expect(pedidos).toHaveLength(0)
})

test('lee los filtros de la URL', () => {
  expect(leerFiltros(new URLSearchParams(''), 2026)).toMatchObject({ anio: 2026, mes: null, orden: 'margen' })
  expect(leerFiltros(new URLSearchParams('anio=todos&mes=13&estado=CANCELADO'), 2026)).toMatchObject({
    anio: null,
    mes: null,
    estado: '',
  })
  expect(leerFiltros(new URLSearchParams('anio=2025&mes=3&cliente=4'), 2026)).toMatchObject({ anio: 2025, mes: 3, cliente: 4 })
})
