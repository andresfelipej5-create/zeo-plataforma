import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthProvider } from './AuthProvider'
import { LoginPage } from './LoginPage'

function respuesta(status: number, cuerpo: unknown) {
  return Promise.resolve(new Response(JSON.stringify(cuerpo), { status }))
}

describe('LoginPage', () => {
  afterEach(() => vi.restoreAllMocks())

  it('muestra el error del servidor si las credenciales son incorrectas', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const ruta = String(url)
      if (ruta.endsWith('/auth/yo/')) return respuesta(403, { detail: 'No autenticado' })
      if (ruta.endsWith('/auth/csrf/')) return respuesta(200, { csrfToken: 'x' })
      return respuesta(400, { detail: 'Usuario o contraseña incorrectos.' })
    })
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    )
    await userEvent.type(screen.getByLabelText('Usuario'), 'mama')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'mala')
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos.')
  })
})
