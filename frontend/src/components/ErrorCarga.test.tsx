import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { ApiError } from '../api/client'
import { PaginaError, PaginaNoEncontrada } from '../app/PaginaError'
import { ErrorCarga } from './ErrorCarga'

describe('ErrorCarga', () => {
  it('dice qué no cargó, por qué y permite intentar de nuevo', async () => {
    const reintentar = vi.fn()
    render(<ErrorCarga error={new TypeError('Failed to fetch')} que="los clientes" onReintentar={reintentar} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar los clientes.')
    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con la plataforma')
    await userEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }))
    expect(reintentar).toHaveBeenCalledOnce()
  })

  it('en singular y con el motivo del servidor', () => {
    render(<ErrorCarga error={new ApiError(404, { detail: 'No encontrado.' })} que="la factura" />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar la factura.')
    expect(screen.getByRole('alert')).toHaveTextContent('No se encontró')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('PaginaError', () => {
  afterEach(() => vi.restoreAllMocks())

  it('si una pantalla falla muestra un mensaje en español con salida, no el error técnico', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    function Rota(): never {
      throw new Error('x is undefined')
    }
    const router = createMemoryRouter([{ path: '/', element: <Rota />, errorElement: <PaginaError /> }])
    render(<RouterProvider router={router} />)
    expect(await screen.findByText('Esta pantalla tuvo un problema')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recargar la página' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toBeInTheDocument()
    expect(screen.queryByText(/x is undefined/)).not.toBeInTheDocument()
  })

  it('una dirección que no existe ofrece volver al inicio', () => {
    const router = createMemoryRouter([{ path: '*', element: <PaginaNoEncontrada /> }], { initialEntries: ['/nada'] })
    render(<RouterProvider router={router} />)
    expect(screen.getByText('Esta página no existe')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
  })
})
