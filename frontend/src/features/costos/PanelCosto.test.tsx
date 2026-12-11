import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { PanelCosto } from './PanelCosto'
import type { Costo } from './types'

// Datos INVENTADOS (CLAUDE.md §6).
const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'mama',
    first_name: '',
    last_name: '',
    email: '',
    roles: [],
    permisos: ['costos.change_costoproyecto'],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const COSTO = {
  id: 12,
  proyecto: 8,
  proyecto_cliente: 'RIO',
  proyecto_referencia: 'MARCA',
  proyecto_descripcion: '',
  empresa: 1,
  empresa_codigo: 'ZEO',
  proveedor: 4,
  proveedor_nombre: 'LUCES DEL SUR',
  categoria: 2,
  categoria_nombre: 'Equipo',
  descripcion: 'Luces',
  valor: '300000.00',
  fecha: '2026-09-15',
  numero_documento: '',
  notas: '',
  activo: true,
  pagado: '0.00',
  saldo: '300000.00',
  vencimiento: null,
  estado_pago: 'SIN_FECHA',
  por_confirmar: false,
  creado_en: 'x',
} as Costo

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

afterEach(() => vi.unstubAllGlobals())

test('empresa que paga: por defecto la del trabajo; se puede elegir la otra (B-5)', async () => {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/empresas/'))
      return responder([
        { id: 1, codigo: 'ZEO', nombre: 'ZËO SAS' },
        { id: 2, codigo: 'JB', nombre: 'JB' },
      ])
    if (url.includes('/costos/12/') && opciones?.method) return responder(COSTO)
    return responder([])
  })
  vi.stubGlobal('fetch', fetchFalso)
  const onListo = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <PanelCosto
          proyecto={{ id: 8, nombre: 'RIO · MARCA', fecha: '2026-09-15', empresa: 'ZEO' }}
          costo={COSTO}
          onCerrar={vi.fn()}
          onListo={onListo}
        />
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  const panel = await screen.findByRole('dialog', { name: 'Corregir costo' })
  const paga = await within(panel).findByLabelText(/¿Qué empresa lo paga\?/)
  expect(paga).toHaveValue('ZEO')
  await userEvent.selectOptions(paga, 'JB')
  expect(within(panel).getByText(/Lo paga JB aunque el trabajo es de ZËO/)).toBeInTheDocument()
  await userEvent.click(within(panel).getByRole('button', { name: 'Guardar cambios' }))
  await waitFor(() => expect(onListo).toHaveBeenCalled())
  const envio = fetchFalso.mock.calls.find(([url, op]) => url.includes('/costos/12/') && op?.method)!
  expect(JSON.parse(String(envio[1]!.body))).toMatchObject({ empresa: 2 })
})