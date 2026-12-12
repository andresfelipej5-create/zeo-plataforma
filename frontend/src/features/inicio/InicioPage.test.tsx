import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { InicioPage } from './InicioPage'
import { CLAVE_RECORDATORIO } from './useRecordatorio'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'mama',
    first_name: 'Ana',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: ['proyectos.view_programacion', 'proyectos.add_programacion'],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const dia = (id: number, fecha: string, cliente: string) => ({
  id,
  proyecto: id,
  proyecto_cliente: cliente,
  proyecto_referencia: '',
  proyecto_descripcion: 'Fotos',
  empresa_codigo: 'ZEO',
  fecha,
  hora_inicio: id === 1 ? '08:00:00' : null,
  hora_fin: null,
  descripcion: '',
  notas: '',
  activo: true,
})

const AGENDA = {
  hoy: '2026-12-07',
  dias: [dia(1, '2026-12-07', 'RIO'), dia(2, '2026-12-08', 'FUSION')],
  sin_agendar: 3,
}

function montar() {
  localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(AGENDA), { status: 200 }))),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: vi.fn() }}>
          <MemoryRouter>
            <InicioPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('InicioPage («Tu día»)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('saluda por el nombre y le cuenta su día en frases', async () => {
    montar()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Ana/)
    expect(await screen.findByText('Hoy es lunes 7 de diciembre.')).toBeInTheDocument()
    expect(screen.getByText('Hoy tienes 1 trabajo: RIO, fotos, a las 8:00 a. m.')).toBeInTheDocument()
    expect(screen.getByText('Mañana tienes 1 trabajo: FUSION.')).toBeInTheDocument()
    expect(screen.getByText(/Hay 3 proyectos que todavía no tienen día/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver los que faltan por agendar' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Agendar un trabajo/ })).toHaveAttribute(
      'href',
      '/calendario?nuevo=2026-12-07',
    )
  })

  it('abrir «Tu día» cuenta como haber visto el recordatorio', async () => {
    montar()
    await waitFor(() => expect(localStorage.getItem(CLAVE_RECORDATORIO)).toBe('2026-12-07'))
  })
})
