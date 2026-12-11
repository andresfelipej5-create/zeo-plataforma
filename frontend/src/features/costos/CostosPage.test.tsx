import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { CostosPage } from './CostosPage'
import { fraseDeuda } from './frases'
import { PanelPago } from './PanelPago'

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: {
      id: 1,
      username: 'mama',
      first_name: '',
      last_name: '',
      email: '',
      roles: ['Operación'],
      permisos,
      is_superuser: false,
    },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

const POR_PAGAR = {
  hoy: '2026-10-15',
  dias_por_vencer: 7,
  saldo: '800000.00',
  vencido: '500000.00',
  por_vencer: '0.00',
  sin_fecha: '300000.00',
  proveedores: [
    {
      proveedor: 4,
      proveedor_nombre: 'LUCES DEL SUR',
      condicion_pago: 'A N días de crédito',
      dias_credito: 15,
      costos: 2,
      saldo: '800000.00',
      vencido: '500000.00',
      por_vencer: '0.00',
      sin_fecha: '0.00',
      proximo_vencimiento: '2026-09-16',
    },
  ],
}

function costo(id: number, valor: string, saldo: string, fecha: string, empresa: 'ZEO' | 'JB' = 'ZEO') {
  return {
    id,
    proyecto: 8,
    proyecto_cliente: 'RIO',
    proyecto_referencia: 'MARCA',
    proyecto_descripcion: '',
    empresa_codigo: empresa,
    proveedor: 4,
    proveedor_nombre: 'LUCES DEL SUR',
    categoria: 2,
    categoria_nombre: 'Equipo',
    descripcion: `Luces ${id}`,
    valor,
    fecha,
    numero_documento: '',
    notas: '',
    activo: true,
    pagado: '0.00',
    saldo,
    vencimiento: null,
    estado_pago: 'VENCIDO',
    creado_en: 'x',
  }
}

const COSTOS = {
  count: 3,
  next: null,
  previous: null,
  results: [
    costo(1, '500000.00', '500000.00', '2026-09-01'),
    costo(2, '300000.00', '300000.00', '2026-10-02'),
    costo(3, '90000.00', '90000.00', '2026-10-03', 'JB'),
  ],
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function Ubicacion() {
  const l = useLocation()
  return <p data-testid="ubicacion">{l.pathname + l.search}</p>
}

afterEach(() => vi.unstubAllGlobals())

describe('fraseDeuda', () => {
  it('dice cuánto se debe y qué está vencido', () => {
    expect(fraseDeuda(POR_PAGAR)).toMatch(/^Usted le debe \$\s?800\.000 a 1 proveedor\. \$\s?500\.000 ya están vencidos/)
  })
  it('al día', () => {
    expect(fraseDeuda({ saldo: '0.00', vencido: '0.00', por_vencer: '0.00', proveedores: [] })).toBe(
      'Está al día: no se le debe nada a ningún proveedor.',
    )
  })
})

describe('CostosPage (ruta vieja)', () => {
  it.each([
    ['/costos', '/cartera?vista=pagar'],
    ['/costos?vista=pagos', '/cartera?vista=historial&historial=hechos'],
    ['/costos?vista=consolidado', '/cartera?vista=historial&historial=consolidado'],
  ])('%s lleva a Cartera', (desde, hasta) => {
    render(
      <MemoryRouter initialEntries={[desde]}>
        <Routes>
          <Route path="/costos" element={<CostosPage />} />
          <Route path="/cartera" element={<Ubicacion />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(hasta)
  })
})

describe('PanelPago', () => {
  it('paga varios costos: el total lo suma el sistema y no mezcla empresas', async () => {
    const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
      if (url.includes('/pagos-proveedor/') && opciones?.method === 'POST') return responder({ id: 1 }, 201)
      if (url.includes('/costos/')) return responder(COSTOS)
      if (url.includes('/cuentas/')) return responder([{ id: 1, codigo: 'BC', nombre: 'Bancolombia', entidad: '', activo: true }])
      return responder({ count: 0, next: null, previous: null, results: [] })
    })
    vi.stubGlobal('fetch', fetchFalso)
    const onListo = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthContext.Provider value={auth(['costos.view_costoproyecto', 'costos.add_pagoproveedor'])}>
          <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: vi.fn() }}>
            <MemoryRouter>
              <PanelPago proveedor={{ id: 4, nombre: 'LUCES DEL SUR' }} onCerrar={vi.fn()} onListo={onListo} />
            </MemoryRouter>
          </EmpresaContext.Provider>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )
    const panel = await screen.findByRole('dialog', { name: 'Pagarle a LUCES DEL SUR' })
    await within(panel).findByText(/Se le deben/)

    const casillas = within(panel).getAllByRole('checkbox')
    await userEvent.click(casillas[0])
    // Al marcar uno de ZËO, el de JB queda bloqueado (un pago sale de una sola empresa).
    expect(casillas[2]).toBeDisabled()
    await userEvent.click(casillas[1])
    expect(within(panel).getByText(/Se registrará un pago de/)).toHaveTextContent(/800\.000/)

    // Abono: si el valor pasa el saldo, avisa y no deja registrar.
    const valor = within(panel).getByLabelText('Valor a pagar de Equipo · Luces 2')
    await userEvent.clear(valor)
    await userEvent.type(valor, '400000')
    expect(within(panel).getByText(/Solo le quedan/)).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Registrar el pago' })).toBeDisabled()

    await userEvent.clear(valor)
    await userEvent.type(valor, '100000')
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))
    await waitFor(() => expect(onListo).toHaveBeenCalled())
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/pagos-proveedor/') && o?.method === 'POST')!
    const cuerpo = JSON.parse(String(llamada[1]!.body))
    expect(cuerpo.aplicaciones).toEqual([
      { costo: 1, valor: '500000.00' },
      { costo: 2, valor: '100000.00' },
    ])
    expect(cuerpo).not.toHaveProperty('valor') // el total lo calcula el servidor
    expect(onListo.mock.calls[0][0]).toMatch(/Listo: se registró el pago de/)
  })

  it('retención al proveedor: baja lo que se le debe y el dinero se ajusta solo', async () => {
    const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
      if (url.includes('/pagos-proveedor/') && opciones?.method === 'POST') return responder({ id: 1 }, 201)
      if (url.includes('/costos/')) return responder({ ...COSTOS, results: [costo(1, '500000.00', '500000.00', '2026-09-01')] })
      return responder([])
    })
    vi.stubGlobal('fetch', fetchFalso)
    const onListo = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthContext.Provider value={auth(['costos.view_costoproyecto', 'costos.add_pagoproveedor'])}>
          <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: vi.fn() }}>
            <MemoryRouter>
              <PanelPago proveedor={{ id: 4, nombre: 'LUCES DEL SUR' }} onCerrar={vi.fn()} onListo={onListo} />
            </MemoryRouter>
          </EmpresaContext.Provider>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )
    const panel = await screen.findByRole('dialog', { name: 'Pagarle a LUCES DEL SUR' })
    await within(panel).findByText(/Se le deben/)
    await userEvent.click(within(panel).getByRole('checkbox'))
    await userEvent.click(within(panel).getByRole('button', { name: 'Le retuve algo' }))
    const fuente = within(panel).getByLabelText('Retención en la fuente')
    await userEvent.clear(fuente)
    await userEvent.type(fuente, '20000')
    // El dinero cubría todo: se ajusta a saldo − retención.
    expect(within(panel).getByLabelText('Valor a pagar de Equipo · Luces 1')).toHaveValue('480.000')
    expect(within(panel).getByText(/Se registrará un pago de/)).toHaveTextContent(/le retiene \$\s?20\.000/)
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))
    await waitFor(() => expect(onListo).toHaveBeenCalled())
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/pagos-proveedor/') && o?.method === 'POST')!
    expect(JSON.parse(String(llamada[1]!.body)).aplicaciones).toEqual([
      { costo: 1, valor: '480000.00', retencion_fuente: '20000.00', retencion_ica: '0' },
    ])
    expect(onListo.mock.calls[0][0]).toMatch(/con \$\s?20\.000 de retenciones/)
  })
})