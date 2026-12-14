import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Navigate, Route, Routes, useLocation } from 'react-router'
import { EVENTO_SESION_CERRADA } from '../../api/client'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './AuthContext'
import { LoginPage } from './LoginPage'

function respuesta(status: number, cuerpo: unknown) {
  return Promise.resolve(new Response(JSON.stringify(cuerpo), { status }))
}

const SIN_SESION = { detail: 'Tu sesión se cerró. Ingresa de nuevo para continuar.', codigo: 'sin_sesion' }
const USUARIO = { id: 1, username: 'mama', first_name: 'Ana', last_name: '', email: '', roles: [], permisos: [], is_superuser: false }

/** Imita a AppLayout: sin sesión manda a Ingresar recordando la página. */
function Pagina() {
  const { usuario } = useAuth()
  const { pathname } = useLocation()
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: pathname }} />
  return (
    <p>
      Página de trabajo de {usuario.username} en {pathname}
    </p>
  )
}

function montar(inicio = '/ingresar', estado?: unknown) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: inicio, state: estado }]}>
        <AuthProvider>
          <Routes>
            <Route path="/ingresar" element={<LoginPage />} />
            <Route path="/facturacion" element={<Pagina />} />
            <Route path="/" element={<Pagina />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function ingresar() {
  await userEvent.type(screen.getByLabelText('Usuario'), 'mama')
  await userEvent.type(screen.getByLabelText('Contraseña'), 'clave')
  await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
}

describe('LoginPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('muestra el error del servidor si las credenciales son incorrectas', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const ruta = String(url)
      if (ruta.endsWith('/auth/yo/')) return respuesta(403, SIN_SESION)
      if (ruta.endsWith('/auth/csrf/')) return respuesta(200, { csrfToken: 'x' })
      return respuesta(400, { detail: 'Usuario o contraseña incorrectos.' })
    })
    montar()
    await ingresar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.')
  })

  it('sin internet dice qué pasó en palabras sencillas (no «Failed to fetch»)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      if (String(url).endsWith('/auth/yo/')) return respuesta(403, SIN_SESION)
      return Promise.reject(new TypeError('Failed to fetch'))
    })
    montar()
    await ingresar()
    expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión con la plataforma')
  })

  it('después de muchos intentos dice cuánto esperar', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const ruta = String(url)
      if (ruta.endsWith('/auth/yo/')) return respuesta(403, SIN_SESION)
      if (ruta.endsWith('/auth/csrf/')) return respuesta(200, { csrfToken: 'x' })
      return respuesta(429, { detail: 'Demasiados intentos seguidos. Espera 12 minutos e intenta de nuevo.', codigo: 'demasiados_intentos' })
    })
    montar()
    await ingresar()
    expect(await screen.findByRole('alert')).toHaveTextContent('Espera 12 minutos')
  })

  it('si la llave de seguridad venció, la renueva y reintenta sin molestar a la persona', async () => {
    let intentos = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const ruta = String(url)
      if (ruta.endsWith('/auth/yo/')) return respuesta(403, SIN_SESION)
      if (ruta.endsWith('/auth/csrf/')) return respuesta(200, { csrfToken: 'x' })
      intentos += 1
      return intentos === 1 ? respuesta(403, { detail: 'La página…', codigo: 'csrf' }) : respuesta(200, USUARIO)
    })
    montar()
    await ingresar()
    expect(await screen.findByText('Página de trabajo de mama en /')).toBeInTheDocument()
    expect(intentos).toBe(2)
  })

  it('al vencer la sesión vuelve a Ingresar con un aviso y después regresa a la misma página', async () => {
    let conSesion = true
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const ruta = String(url)
      if (ruta.endsWith('/auth/yo/')) return conSesion ? respuesta(200, USUARIO) : respuesta(403, SIN_SESION)
      if (ruta.endsWith('/auth/csrf/')) return respuesta(200, { csrfToken: 'x' })
      return respuesta(200, USUARIO)
    })
    montar('/facturacion')
    expect(await screen.findByText('Página de trabajo de mama en /facturacion')).toBeInTheDocument()
    conSesion = false
    act(() => window.dispatchEvent(new Event(EVENTO_SESION_CERRADA)))
    expect(await screen.findByText(/Tu sesión se cerró por seguridad/)).toBeInTheDocument()
    await ingresar()
    expect(await screen.findByText('Página de trabajo de mama en /facturacion')).toBeInTheDocument()
  })
})
