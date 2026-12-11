import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { AuthContext, type EstadoAuth } from '../features/auth/AuthContext'
import { EmpresaProvider } from '../features/empresa/EmpresaProvider'
import { CLAVE_RECORDATORIO } from '../features/inicio/useRecordatorio'
import { AppLayout } from './AppLayout'
import { CLAVE_MENU } from './useMenuColapsado'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'zeo',
    first_name: 'Ana',
    last_name: '',
    email: '',
    roles: ['Administrador'],
    permisos: [],
    is_superuser: true,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const AGENDA = {
  hoy: '2026-12-07',
  dias: [
    {
      id: 1,
      proyecto: 8,
      proyecto_cliente: 'RIO',
      proyecto_referencia: '',
      proyecto_descripcion: '',
      empresa_codigo: 'ZEO',
      fecha: '2026-12-07',
      hora_inicio: null,
      hora_fin: null,
      descripcion: 'Rodaje',
      notas: '',
      activo: true,
    },
  ],
  sin_agendar: 0,
}

function montar() {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(AGENDA), { status: 200 }))),
  )
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <EmpresaProvider>
          <MemoryRouter initialEntries={['/clientes']}>
            <Routes>
              <Route element={<AppLayout />}>
                <Route path="/clientes" element={<p>Contenido</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </EmpresaProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('AppLayout', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.unstubAllGlobals())

  it('muestra los módulos con su nombre y marca el activo', () => {
    montar()
    expect(screen.getByRole('link', { name: 'Clientes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /Cotizaciones/ })).toBeInTheDocument()
  })

  it('menú blanco: el activo va en negro con texto blanco y los demás en gris (T-63)', () => {
    montar()
    expect(screen.getByRole('navigation', { name: 'Módulos' }).closest('aside')).toHaveClass('bg-superficie', 'border-r')
    expect(screen.getByRole('link', { name: 'Clientes' })).toHaveClass('text-sobre-acento')
    expect(screen.getByTestId('marca-activo')).toHaveClass('bg-tinta')
    expect(screen.getByRole('link', { name: /Cotizaciones/ })).toHaveClass('text-tinta-suave', 'hover:bg-hundido/70')
  })

  it('el logo se ve completo: ninguna letra cambia de color al pasar el mouse', () => {
    montar()
    const logo = screen.getAllByLabelText('ZËO')[0]
    const letras = logo.querySelectorAll('[data-letra]')
    expect([...letras].map((l) => l.textContent)).toEqual(['Z', 'Ë', 'O'])
    for (const letra of letras) expect(letra.className).not.toMatch(/hover:(text|opacity|bg)-/)
  })

  it('oculta y muestra el menú, y lo recuerda', async () => {
    const { unmount } = montar()
    const boton = screen.getByRole('button', { name: 'Ocultar menú' })
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(boton)
    expect(screen.getByRole('button', { name: 'Mostrar menú' })).toHaveAttribute('aria-expanded', 'false')
    expect(localStorage.getItem(CLAVE_MENU)).toBe('1')
    // Oculto, cada módulo conserva su nombre (lector de pantalla) y lo muestra en una etiqueta al pasar el mouse.
    const cotizaciones = screen.getByRole('link', { name: 'Cotizaciones' })
    await userEvent.hover(cotizaciones)
    expect(screen.getByTestId('etiqueta-menu')).toHaveTextContent('Cotizaciones')
    await userEvent.unhover(cotizaciones)
    expect(screen.queryByTestId('etiqueta-menu')).not.toBeInTheDocument()
    unmount()
    montar()
    expect(screen.getByRole('button', { name: 'Mostrar menú' })).toBeInTheDocument()
  })

  it('el recordatorio diario aparece una vez al día y la campana cuenta los trabajos de hoy', async () => {
    const { unmount } = montar()
    const aviso = await screen.findByRole('region', { name: 'Recordatorio de hoy' })
    expect(aviso).toHaveTextContent('Hoy tiene 1 trabajo: RIO, rodaje.')
    expect(screen.getByRole('link', { name: 'Recordatorios. Hoy tiene 1 trabajo.' })).toHaveAttribute('href', '/')

    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('region', { name: 'Recordatorio de hoy' })).not.toBeInTheDocument()
    expect(localStorage.getItem(CLAVE_RECORDATORIO)).toBe('2026-12-07')

    // Mismo día: ya no vuelve a salir.
    unmount()
    montar()
    await screen.findByRole('link', { name: /Recordatorios/ })
    expect(screen.queryByRole('region', { name: 'Recordatorio de hoy' })).not.toBeInTheDocument()
  })
})
