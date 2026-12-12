import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { CalendarioPage } from './CalendarioPage'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'mama',
    first_name: '',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: ['proyectos.add_proyecto', 'proyectos.add_programacion', 'proyectos.change_programacion'],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const DIA = {
  id: 1,
  proyecto: 8,
  proyecto_cliente: 'RIO',
  proyecto_referencia: 'MARCA',
  proyecto_descripcion: 'Fotos',
  proyecto_estado: 'EN_CURSO',
  proyecto_estado_nombre: 'En curso',
  empresa_codigo: 'ZEO',
  fecha: '2026-09-15',
  hora_inicio: '08:00:00',
  hora_fin: null,
  descripcion: 'Rodaje',
  lugar: 'Estudio Chapinero',
  notas: '',
  activo: true,
}

const PROYECTO = {
  id: 8,
  empresa: 'ZEO',
  empresa_codigo: 'ZEO',
  cliente: 3,
  cliente_nombre: 'RIO',
  referencia: 'MARCA',
  descripcion: 'Fotos',
  estado: 'PROGRAMADO',
  valor_neto: '500000.00',
  cotizacion: null,
  cotizacion_numero: '',
  desglose: [],
  programacion: [DIA],
  notas: '',
  anio: 2026,
  mes: 9,
  actualizado_en: 'x',
}

const CLIENTES = { count: 1, next: null, previous: null, results: [{ id: 5, nombre: 'FUSION', numero_documento: '' }] }

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar(empresa: 'ZEO' | 'AMBAS' = 'AMBAS', ruta = '/calendario?mes=2026-09') {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/programacion/')) return responder([DIA])
    if (url.includes('/proyectos/8/')) return responder(PROYECTO)
    if (url.includes('/clientes/')) return responder(CLIENTES)
    if (url.includes('/proyectos/') && opciones?.method === 'POST') return responder({ id: 20 }, 201)
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <EmpresaContext.Provider value={{ empresa, setEmpresa: vi.fn() }}>
          <MemoryRouter initialEntries={[ruta]}>
            <CalendarioPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

describe('CalendarioPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('pide las semanas completas del mes y pinta los trabajos', async () => {
    const fetchFalso = montar()
    expect(screen.getByRole('heading', { name: 'Septiembre 2026' })).toBeInTheDocument()
    const entradas = await screen.findAllByRole('button', { name: /RIO · MARCA/ })
    expect(entradas[0]).toHaveTextContent('08:00')
    const url = fetchFalso.mock.calls[0][0]
    expect(url).toContain('desde=2026-08-31')
    expect(url).toContain('hasta=2026-10-04')
    expect(url).toContain('activo=true')
    expect(url).not.toContain('empresa=')
  })

  it('filtra por la empresa elegida arriba', async () => {
    const fetchFalso = montar('ZEO')
    await waitFor(() => expect(fetchFalso).toHaveBeenCalled())
    expect(fetchFalso.mock.calls[0][0]).toContain('empresa=ZEO')
  })

  it('tocar un trabajo abre su panel para verlo, moverlo o quitarlo', async () => {
    montar()
    await userEvent.click((await screen.findAllByRole('button', { name: /RIO · MARCA/ }))[0])
    const panel = screen.getByRole('dialog', { name: 'RIO · MARCA' })
    expect(within(panel).getByLabelText('Fecha')).toHaveValue('2026-09-15')
    expect(within(panel).getByRole('button', { name: 'Quitar del calendario' })).toBeInTheDocument()
    // Sin cotización ni desglose: el valor se puede poner aquí mismo.
    expect(await within(panel).findByText(/sin cotización/)).toBeInTheDocument()
    expect(within(panel).getByLabelText(/Valor antes de IVA/)).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: /Abrir el proyecto completo/ })).toHaveAttribute(
      'href',
      '/proyectos/8',
    )
  })

  it('agenda un trabajo nuevo sin cotización desde el «+» de un día, en un solo paso', async () => {
    const fetchFalso = montar()
    await userEvent.click(screen.getByRole('button', { name: /Agendar un trabajo el 15 .*sep.*2026/ }))
    const panel = screen.getByRole('dialog', { name: 'Agendar un trabajo' })
    expect(within(panel).getByText(/^Se agendará el 15 .*2026\.$/)).toBeInTheDocument()
    // Sin cliente no deja agendar, y lo dice.
    expect(within(panel).getByRole('button', { name: 'Agendar trabajo' })).toBeDisabled()
    expect(within(panel).getByText('Elige o escribe el cliente.')).toBeInTheDocument()

    await userEvent.type(within(panel).getByRole('combobox', { name: /Cliente/ }), 'FUS')
    await userEvent.click(await within(panel).findByRole('option', { name: /FUSION/ }))
    await userEvent.click(within(panel).getByRole('radio', { name: /JB/ }))
    await userEvent.type(within(panel).getByLabelText('Trabajo'), 'Fotos de evento')
    await userEvent.clear(within(panel).getByLabelText('Último día'))
    await userEvent.type(within(panel).getByLabelText('Último día'), '2026-09-17')
    expect(within(panel).getByText(/Se agendarán 3 días/)).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Agendar trabajo' }))

    const envio = fetchFalso.mock.calls.find(([u, o]) => u.includes('/proyectos/') && o?.method === 'POST')
    expect(JSON.parse(String(envio?.[1]?.body))).toEqual({
      empresa: 'JB',
      cliente: 5,
      descripcion: 'Fotos de evento',
      referencia: '',
      agendar: {
        desde: '2026-09-15',
        hasta: '2026-09-17',
        descripcion: '',
        lugar: '',
        hora_inicio: null,
        hora_fin: null,
      },
    })
    expect(await screen.findByText(/FUSION quedó agendado \(3 días\)/)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  // --- T-62: vistas, color por estado, detalle al pasar el mouse y festivos -----------------------------------

  it('cada trabajo lleva el color de su estado y la leyenda está a la vista', async () => {
    montar()
    const entrada = (await screen.findAllByRole('button', { name: /RIO · MARCA/ }))[0]
    expect(entrada).toHaveClass('bg-alerta-suave')
    expect(entrada).toHaveAccessibleName(/En curso/)
    const leyenda = screen.getByRole('list', { name: 'Leyenda de colores' })
    for (const texto of ['Programado', 'En curso', 'Realizado', 'Cancelado', 'Festivo']) {
      expect(within(leyenda).getByText(texto)).toBeInTheDocument()
    }
  })

  it('al pasar el mouse muestra cliente, lugar, hora y estado', async () => {
    montar()
    await userEvent.hover((await screen.findAllByRole('button', { name: /RIO · MARCA/ }))[0])
    const detalle = await screen.findByRole('tooltip')
    expect(detalle).toHaveTextContent('RIO · MARCA')
    expect(detalle).toHaveTextContent('Estudio Chapinero')
    expect(detalle).toHaveTextContent('08:00')
    expect(detalle).toHaveTextContent('En curso · ZËO')
  })

  it('cambia a semana y a día, y pide solo esas fechas', async () => {
    const fetchFalso = montar()
    await screen.findAllByRole('button', { name: /RIO · MARCA/ })
    await userEvent.click(screen.getByRole('button', { name: 'Semana' }))
    expect(screen.getByRole('heading', { name: '31 de agosto – 6 de septiembre de 2026' })).toBeInTheDocument()
    await waitFor(() => expect(fetchFalso.mock.calls.at(-1)?.[0]).toContain('hasta=2026-09-06'))
    await userEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    expect(screen.getByRole('heading', { name: '7 – 13 de septiembre de 2026' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }))
    // En la semana del 14 al 20 se ve la tarjeta completa, con el lugar.
    expect(await screen.findByText(/Rodaje · Estudio Chapinero/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ver el día 15 / }))
    expect(screen.getByRole('heading', { name: 'Martes 15 de septiembre de 2026' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Día' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('marca los festivos de Colombia con su nombre', async () => {
    montar('AMBAS', '/calendario?mes=2026-12')
    expect(await screen.findByText('Inmaculada Concepción')).toBeInTheDocument()
    expect(screen.getByText('Navidad')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ver el día 25 .*, festivo: Navidad/ })).toBeInTheDocument()
  })

  it('el día festivo se ve en la vista de día', async () => {
    montar('AMBAS', '/calendario?vista=dia&fecha=2026-07-20')
    expect(screen.getByRole('heading', { name: 'Lunes 20 de julio de 2026' })).toBeInTheDocument()
    expect(await screen.findByText('Festivo: Día de la Independencia')).toBeInTheDocument()
  })

  it('avisa (sin impedir) si se agenda un trabajo en un festivo', async () => {
    montar('AMBAS', '/calendario?mes=2026-12')
    await userEvent.click(screen.getByRole('button', { name: /Agendar un trabajo el 08 .*dic.*2026/ }))
    const panel = screen.getByRole('dialog', { name: 'Agendar un trabajo' })
    expect(within(panel).getByText(/Inmaculada Concepción\) es festivo/)).toBeInTheDocument()
    await userEvent.clear(within(panel).getByLabelText('Último día'))
    await userEvent.type(within(panel).getByLabelText('Último día'), '2026-12-09')
    expect(within(panel).getByText(/Inmaculada Concepción\) es festivo/)).toBeInTheDocument()
  })
})
