import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import type { Proyecto } from '../proyectos/types'
import { CostosProyecto } from './CostosProyecto'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'mama',
    first_name: '',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: ['costos.view_costoproyecto', 'costos.add_costoproyecto', 'costos.change_costoproyecto'],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const PROYECTO = {
  id: 8,
  empresa: 'ZEO',
  cliente: 3,
  cliente_nombre: 'RIO',
  referencia: 'MARCA',
  descripcion: 'Fotos',
  estado: 'PROGRAMADO',
  valor_neto: '2000000.00',
  cotizacion: 40,
  cotizacion_numero: 'ZEO-2026-0040',
  desglose: [],
  programacion: [],
  notas: '',
  anio: 2026,
  mes: 9,
  fecha_inicio: '2026-09-15',
  fecha_fin: null,
  creado_en: '2026-09-01T10:00:00Z',
  actualizado_en: 'x',
} as unknown as Proyecto

const SUGERIDOS = [
  {
    proveedor: 4,
    proveedor_nombre: 'LUCES DEL SUR',
    proveedor_activo: true,
    categoria: 2,
    categoria_nombre: 'Asistencia',
    descripcion: 'Asistente',
    valor: '850000.00',
    fecha: '2026-09-15',
    items_sin_costo: 0,
    ya_registrado: false,
  },
  {
    proveedor: 5,
    proveedor_nombre: 'ESTUDIO NORTE',
    proveedor_activo: true,
    categoria: 7,
    categoria_nombre: 'Espacio',
    descripcion: 'Estudio',
    valor: '0.00',
    fecha: '2026-09-15',
    items_sin_costo: 1,
    ya_registrado: false,
  },
]

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar() {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/costos/sugeridos/')) return responder(SUGERIDOS)
    if (url.includes('/costos/resumen/')) return responder({ cantidad: 0, valor: '0.00', pagado: '0.00', saldo: '0.00' })
    if (url.includes('/costos/registrar-varios/') && opciones?.method === 'POST') return responder([], 201)
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <MemoryRouter>
          <CostosProyecto proyecto={PROYECTO} />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

afterEach(() => vi.unstubAllGlobals())

describe('CostosProyecto', () => {
  it('avisa que la cotización tiene costos sin registrar y los trae con un clic', async () => {
    const fetchFalso = montar()
    expect(await screen.findByText(/La cotización tiene 2 costos de proveedores/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Traer los costos de la cotización' }))
    const panel = await screen.findByRole('dialog', { name: 'Traer los costos de la cotización' })

    // El que no tenía costo estimado no viene marcado y pide escribir el valor.
    expect(within(panel).getByText(/escriba cuánto cobra/)).toBeInTheDocument()
    expect(within(panel).getByText(/Se registrará 1 costo por/)).toHaveTextContent(/850\.000/)

    await userEvent.type(within(panel).getByLabelText('Valor para ESTUDIO NORTE, Espacio'), '200000')
    expect(within(panel).getByText(/Se registrarán 2 costos por/)).toHaveTextContent(/1\.050\.000/)
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar los costos elegidos' }))

    await waitFor(() => expect(screen.getByText(/Listo: se registraron 2 costos/)).toBeInTheDocument())
    const llamada = fetchFalso.mock.calls.find(([u]) => u.includes('/registrar-varios/'))!
    const cuerpo = JSON.parse(String(llamada[1]!.body))
    expect(cuerpo.proyecto).toBe(8)
    expect(cuerpo.costos.map((c: { valor: string }) => c.valor)).toEqual(['850000.00', '200000.00'])
  })
})
