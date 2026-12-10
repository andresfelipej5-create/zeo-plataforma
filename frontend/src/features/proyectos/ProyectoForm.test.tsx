import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { ProyectoForm } from './ProyectoForm'
import type { DatosProyecto } from './types'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'prueba',
    first_name: '',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: [],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const VACIO: DatosProyecto = {
  empresa: 'ZEO',
  cliente: 5,
  referencia: 'MARCA',
  descripcion: '',
  fecha_inicio: '',
  fecha_fin: '',
  anio: '2026',
  mes: '9',
  notas: '',
  desglose: [],
}

function montar(props: Partial<Parameters<typeof ProyectoForm>[0]> = {}) {
  const onGuardar = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const datos = url.includes('/categorias/')
        ? [
            { id: 1, nombre: 'Asistencia' },
            { id: 2, nombre: 'Equipos' },
          ]
        : { count: 0, next: null, previous: null, results: [] }
      return Promise.resolve(new Response(JSON.stringify(datos), { status: 200 }))
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <MemoryRouter>
          <ProyectoForm
            esNuevo
            inicial={VACIO}
            clienteNombre="RIO"
            textoBoton="Crear proyecto"
            onGuardar={onGuardar}
            {...props}
          />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return onGuardar
}

describe('ProyectoForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sin cotización: el valor es la suma del desglose y se envía por concepto', async () => {
    const onGuardar = montar()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar concepto' }))
    await screen.findByRole('option', { name: 'Asistencia' })
    await userEvent.selectOptions(screen.getByLabelText('Concepto 1'), '1')
    await userEvent.type(screen.getByLabelText('Valor del concepto 1'), '700000')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar concepto' }))
    await userEvent.selectOptions(screen.getByLabelText('Concepto 2'), '2')
    await userEvent.type(screen.getByLabelText('Valor del concepto 2'), '300000')

    // Un concepto ya usado no se ofrece otra vez.
    expect(screen.getByLabelText('Concepto 2')).not.toHaveTextContent('Asistencia')
    expect(screen.getByText(/1\.000\.000/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Crear proyecto' }))
    expect(onGuardar).toHaveBeenCalledWith(
      expect.objectContaining({
        anio: 2026,
        mes: 9,
        desglose: [
          { categoria: 1, valor: '700000.00' },
          { categoria: 2, valor: '300000.00' },
        ],
      }),
    )
  })

  it('con fecha de inicio no pide el mes: lo saca el servidor de la fecha', async () => {
    const onGuardar = montar({ inicial: { ...VACIO, fecha_inicio: '2026-10-05' } })
    expect(screen.queryByLabelText(/Mes del trabajo/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear proyecto' }))
    const cuerpo = onGuardar.mock.calls[0][0]
    expect(cuerpo.fecha_inicio).toBe('2026-10-05')
    expect(cuerpo).not.toHaveProperty('mes')
  })

  it('si viene de una cotización, el valor no se edita ni se envía', async () => {
    const onGuardar = montar({
      esNuevo: false,
      cotizacion: { id: 3, numero: 'ZEO-2026-0003' },
      valorGuardado: '1400000.00',
      inicial: { ...VACIO, desglose: [{ categoria: 1, categoria_nombre: 'Asistencia', valor: '1400000.00' }] },
      textoBoton: 'Guardar cambios',
    })
    expect(screen.getByRole('link', { name: 'N.º ZEO-2026-0003' })).toHaveAttribute('href', '/cotizaciones/3')
    expect(screen.queryByRole('button', { name: 'Agregar concepto' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(onGuardar.mock.calls[0][0]).not.toHaveProperty('desglose')
  })
})
