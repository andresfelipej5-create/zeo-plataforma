import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext, type FiltroEmpresa } from '../empresa/EmpresaContext'
import { EgresosPage } from './EgresosPage'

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

const CATEGORIAS = [
  { id: 1, codigo: 'ARRIENDO', nombre: 'Arriendo', descripcion: 'Arriendo de la oficina.', es_gasto_fijo: true, orden: 10, activo: true },
  { id: 2, codigo: 'SERVICIOS', nombre: 'Servicios', descripcion: 'Internet y energía.', es_gasto_fijo: true, orden: 20, activo: true },
  {
    id: 3,
    codigo: 'PROVEEDORES',
    nombre: 'Proveedores sin un trabajo',
    descripcion: 'Pagos que no son costo de un trabajo.',
    es_gasto_fijo: false,
    orden: 30,
    activo: true,
  },
]

const EGRESO = {
  id: 7,
  empresa: 'ZEO',
  fecha: '2026-10-05',
  categoria: 1,
  categoria_nombre: 'Arriendo',
  concepto: 'Arriendo de octubre',
  valor: '2500000.00',
  cuenta: 1,
  cuenta_nombre: 'Bancolombia',
  proveedor: null,
  proveedor_nombre: '',
  beneficiario: 'Arrendador de prueba',
  pagado_a: 'Arrendador de prueba',
  referencia: '',
  notas: '',
  activo: true,
  creado_en: 'x',
}

const RESUMEN = {
  cantidad: 2,
  total: '2800000.00',
  anulados: 1,
  por_categoria: [
    { categoria: 1, nombre: 'Arriendo', total: '2500000.00', cantidad: 1 },
    { categoria: 2, nombre: 'Servicios', total: '300000.00', cantidad: 1 },
  ],
}

const GASTOS = [
  {
    id: 21,
    empresa: 'ZEO',
    categoria: 1,
    categoria_nombre: 'Arriendo',
    concepto: 'Arriendo oficina',
    valor: '2000000.00',
    dia_pago: 5,
    notas: '',
    activo: true,
    creado_en: 'x',
  },
  {
    id: 22,
    empresa: 'ZEO',
    categoria: 2,
    categoria_nombre: 'Servicios',
    concepto: 'Internet',
    valor: '150000.00',
    dia_pago: 20,
    notas: '',
    activo: true,
    creado_en: 'x',
  },
]

const MES = {
  periodo: '2026-10',
  planeado: '2150000.00',
  pagado: '1000000.00',
  falta: '1150000.00',
  filas: [
    {
      gasto_fijo: 22,
      concepto: 'Internet',
      categoria: 2,
      categoria_nombre: 'Servicios',
      empresa: 'ZEO',
      activo: true,
      dia_pago: 20,
      fecha_pago: '2026-10-20',
      plan: 2,
      planeado: '150000.00',
      pagado: '0.00',
      pagos: 0,
      falta: '150000.00',
      estado: 'PENDIENTE',
      atrasado: false,
    },
    {
      gasto_fijo: 21,
      concepto: 'Arriendo oficina',
      categoria: 1,
      categoria_nombre: 'Arriendo',
      empresa: 'ZEO',
      activo: true,
      dia_pago: 5,
      fecha_pago: '2026-10-05',
      plan: 1,
      planeado: '2000000.00',
      pagado: '1000000.00',
      pagos: 1,
      falta: '1000000.00',
      estado: 'PARCIAL',
      atrasado: true,
    },
  ],
  sin_planear: [{ gasto_fijo: 23, concepto: 'Energía', valor: '300000.00' }],
  sin_asociar: { cantidad: 1, total: '70000.00' },
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

/** «Registrar egresos» › «Registrarlo a mano» abre el formulario de un egreso sin factura. */
async function abrirAMano() {
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar egresos' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Registrarlo a mano' }))
}

function montar(permisos: string[], empresa: FiltroEmpresa = 'ZEO', costosPendientes = 0, ruta = '/egresos') {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/gastos-fijos/mes/')) return responder(MES)
    if (url.includes('/gastos-fijos/preparar-mes/')) return responder({ creados: 1 })
    if (url.includes('/gastos-fijos/')) return responder(GASTOS)
    if (url.includes('/egresos/resumen/')) return responder(RESUMEN)
    if (url.includes('/egresos/') && opciones?.method === 'POST') return responder({ ...EGRESO, id: 8 }, 201)
    if (url.includes('/egresos/')) return responder({ count: 1, next: null, previous: null, results: [EGRESO] })
    if (url.includes('/categorias-egreso/')) return responder(CATEGORIAS)
    if (url.includes('/cuentas/')) return responder([{ id: 1, codigo: 'BC', nombre: 'Bancolombia', entidad: '', activo: true }])
    if (url.includes('/proveedores/'))
      return responder({
        count: 1,
        next: null,
        previous: null,
        results: [{ id: 4, nombre: 'LUCES DEL SUR', condicion_pago: '', dias_credito: null, activo: true }],
      })
    if (url.includes('/costos/')) return responder({ count: costosPendientes, next: null, previous: null, results: [] })
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth(permisos)}>
        <EmpresaContext.Provider value={{ empresa, setEmpresa: vi.fn() }}>
          <MemoryRouter initialEntries={[ruta]}>
            <EgresosPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

afterEach(() => vi.unstubAllGlobals())

describe('EgresosPage', () => {
  it('muestra el total del servidor, el reparto por categoría y la lista', async () => {
    montar(['egresos.view_egreso'])
    const tarjeta = await screen.findByRole('region', { name: 'Salió en el mes' })
    await within(tarjeta).findByText(/2\.800\.000/)
    expect(tarjeta).toHaveTextContent('2 egresos · 1 anulado (no suman)')
    const barras = screen.getByRole('list', { name: 'Egresos por categoría' })
    expect(within(barras).getByText('Arriendo')).toBeInTheDocument()
    expect(await screen.findByText('Arriendo de octubre')).toBeInTheDocument()
    expect(screen.getByText('A Arrendador de prueba')).toBeInTheDocument()
    // Sin permiso de registrar, no hay botón.
    expect(screen.queryByRole('button', { name: 'Registrar egresos' })).not.toBeInTheDocument()
  })

  it('tocar una categoría filtra la lista y el resumen', async () => {
    const fetchFalso = montar(['egresos.view_egreso'])
    const barras = await screen.findByRole('list', { name: 'Egresos por categoría' })
    await userEvent.click(within(barras).getByRole('button', { name: /Servicios/ }))
    await waitFor(() =>
      expect(fetchFalso.mock.calls.some(([u]) => u.includes('/egresos/resumen/') && u.includes('categoria=2'))).toBe(true),
    )
    expect(fetchFalso.mock.calls.some(([u]) => u.includes('/egresos/?') && u.includes('categoria=2'))).toBe(true)
  })

  it('registra un egreso con la empresa de la barra y explica lo que se va a guardar', async () => {
    const fetchFalso = montar(['egresos.view_egreso', 'egresos.add_egreso'])
    await abrirAMano()
    const panel = await screen.findByRole('dialog', { name: 'Registrar un egreso' })
    expect(within(panel).getByLabelText(/¿De qué empresa salió\?/)).toHaveValue('ZEO')
    await within(panel).findByRole('option', { name: 'Arriendo' })
    await userEvent.selectOptions(within(panel).getByLabelText(/¿Para qué fue\?/), '1')
    expect(within(panel).getByText('Arriendo de la oficina.')).toBeInTheDocument()
    const boton = within(panel).getByRole('button', { name: 'Registrar egreso' })
    expect(boton).toBeDisabled()
    await userEvent.type(within(panel).getByLabelText(/¿A quién se le pagó\?/), 'Arrendador de prueba')
    await userEvent.type(within(panel).getByLabelText(/¿Qué se pagó\?/), 'Arriendo de octubre')
    await userEvent.type(within(panel).getByLabelText(/Valor que salió/), '2500000')
    expect(within(panel).getByText(/Se registrará: salieron/)).toHaveTextContent(/2\.500\.000.*ZËO por arriendo.*Arrendador de prueba/)
    await userEvent.click(boton)
    await waitFor(() => expect(screen.getByText(/Listo: se registró que salieron/)).toBeInTheDocument())
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/egresos/') && o?.method === 'POST')!
    expect(JSON.parse(String(llamada[1]!.body))).toMatchObject({
      empresa: 'ZEO',
      categoria: 1,
      concepto: 'Arriendo de octubre',
      valor: '2500000.00',
      proveedor: null,
      beneficiario: 'Arrendador de prueba',
      cuenta: null,
      gasto_fijo: null,
    })
  })

  it('al elegir una categoría con gastos fijos, ofrece asociarlo y propone su valor', async () => {
    montar(['egresos.view_egreso', 'egresos.add_egreso'])
    await abrirAMano()
    const panel = await screen.findByRole('dialog', { name: 'Registrar un egreso' })
    await within(panel).findByRole('option', { name: 'Servicios' })
    expect(within(panel).queryByLabelText(/¿Paga un gasto fijo\?/)).not.toBeInTheDocument()
    await userEvent.selectOptions(within(panel).getByLabelText(/¿Para qué fue\?/), '2')
    const gasto = await within(panel).findByLabelText(/¿Paga un gasto fijo\?/)
    expect(within(gasto).getAllByRole('option').map((o) => o.textContent)).toEqual(['No, es un pago suelto', 'Internet'])
    await userEvent.selectOptions(gasto, '22')
    expect(within(panel).getByLabelText(/Valor que salió/)).toHaveValue('150.000')
  })

  it('con las dos empresas en la barra, pide elegir la empresa', async () => {
    montar(['egresos.view_egreso', 'egresos.add_egreso'], 'AMBAS')
    await abrirAMano()
    const panel = await screen.findByRole('dialog', { name: 'Registrar un egreso' })
    expect(within(panel).getByLabelText(/¿De qué empresa salió\?/)).toHaveValue('')
  })

  it('un pago a un proveedor con costos por pagar avisa que puede ir en Cartera', async () => {
    montar(['egresos.view_egreso', 'egresos.add_egreso', 'costos.view_costoproyecto'], 'ZEO', 2)
    await abrirAMano()
    const panel = await screen.findByRole('dialog', { name: 'Registrar un egreso' })
    await within(panel).findByRole('option', { name: 'Proveedores sin un trabajo' })
    await userEvent.selectOptions(within(panel).getByLabelText(/¿Para qué fue\?/), '3')
    expect(within(panel).queryByLabelText(/¿A quién se le pagó\?/)).not.toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('combobox', { name: /Proveedor/ }))
    await userEvent.click(await within(panel).findByRole('option', { name: /LUCES DEL SUR/ }))
    expect(await within(panel).findByText(/tiene 2 costos de trabajos por pagar/)).toBeInTheDocument()
  })

  it('gastos fijos: planeado vs pagado, atrasados, preparar el mes y lo sin asociar', async () => {
    const fetchFalso = montar(
      ['egresos.view_egreso', 'egresos.view_gastofijo', 'egresos.add_gastofijo'],
      'ZEO',
      0,
      '/egresos?vista=gastos-fijos',
    )
    expect(screen.getByRole('tab', { name: 'Gastos fijos del mes' })).toHaveAttribute('aria-selected', 'true')
    const falta = await screen.findByRole('region', { name: 'Falta por pagar' })
    await within(falta).findByText(/1\.150\.000/)
    expect(falta).toHaveTextContent('1 gasto atrasado')
    expect(await screen.findByText('Atrasado (pagado en parte)')).toBeInTheDocument()
    expect(screen.getByText('Pendiente')).toBeInTheDocument()
    expect(screen.getByText(/«Energía» todavía no está en el plan/)).toBeInTheDocument()
    expect(screen.getByText(/Hay 1 egreso de este mes/)).toBeInTheDocument()
    // Sin permiso de registrar egresos no hay botón de pagar.
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Preparar el mes' }))
    await waitFor(() => expect(screen.getByText(/se agregaron 1 gasto fijo al plan/)).toBeInTheDocument())
    const llamada = fetchFalso.mock.calls.find(([u]) => u.includes('/preparar-mes/'))!
    expect(JSON.parse(String(llamada[1]!.body))).toEqual({ periodo: expect.stringMatching(/^\d{4}-\d{2}$/), empresa: 'ZEO' })
  })

  it('registrar el pago de un gasto fijo propone lo que falta y lo asocia', async () => {
    const fetchFalso = montar(
      ['egresos.view_egreso', 'egresos.add_egreso', 'egresos.view_gastofijo'],
      'ZEO',
      0,
      '/egresos?vista=gastos-fijos',
    )
    const filas = await screen.findAllByRole('button', { name: 'Registrar pago' })
    await userEvent.click(filas[1]) // Arriendo oficina: falta 1.000.000
    const panel = await screen.findByRole('dialog', { name: 'Registrar un egreso' })
    expect(within(panel).getByLabelText(/Valor que salió/)).toHaveValue('1.000.000')
    expect(within(panel).getByLabelText(/¿Paga un gasto fijo\?/)).toHaveValue('21')
    expect((within(panel).getByLabelText(/¿Qué se pagó\?/) as HTMLInputElement).value).toMatch(/^Arriendo oficina de \w+ de \d{4}$/)
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar egreso' }))
    await waitFor(() => expect(screen.getByText(/Listo: se registró que salieron/)).toBeInTheDocument())
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/egresos/') && o?.method === 'POST')!
    expect(JSON.parse(String(llamada[1]!.body))).toMatchObject({ gasto_fijo: 21, categoria: 1, valor: '1000000.00' })
  })
})