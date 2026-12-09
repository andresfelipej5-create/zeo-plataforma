import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../api/client'
import { ClienteForm } from './ClienteForm'
import { CLIENTE_VACIO } from './types'

describe('ClienteForm', () => {
  it('envía los datos escritos (plazo vacío = null)', async () => {
    const onGuardar = vi.fn().mockResolvedValue(undefined)
    render(<ClienteForm inicial={CLIENTE_VACIO} onGuardar={onGuardar} textoBoton="Crear cliente" />)
    await userEvent.type(screen.getByLabelText(/Nombre/), 'Agencia Prueba')
    await userEvent.selectOptions(screen.getByLabelText('Tipo de documento'), 'NIT')
    await userEvent.type(screen.getByLabelText('Número'), '901900431')
    await userEvent.click(screen.getByRole('button', { name: 'Crear cliente' }))
    expect(onGuardar).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Agencia Prueba',
        tipo_documento: 'NIT',
        numero_documento: '901900431',
        dias_pago: null,
      }),
    )
  })

  it('convierte el plazo de pago a número', async () => {
    const onGuardar = vi.fn().mockResolvedValue(undefined)
    render(<ClienteForm inicial={CLIENTE_VACIO} onGuardar={onGuardar} />)
    await userEvent.type(screen.getByLabelText(/Nombre/), 'X')
    await userEvent.type(screen.getByLabelText('Plazo de pago (días)'), '60')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onGuardar).toHaveBeenCalledWith(expect.objectContaining({ dias_pago: 60 }))
  })

  it('muestra el error del servidor junto al campo', async () => {
    const onGuardar = vi
      .fn()
      .mockRejectedValue(new ApiError(400, { nombre: ['Ya existe un cliente con el nombre «FUSION».'] }))
    render(<ClienteForm inicial={CLIENTE_VACIO} onGuardar={onGuardar} />)
    await userEvent.type(screen.getByLabelText(/Nombre/), 'FUSION')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('Ya existe un cliente con el nombre «FUSION».')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Revise los campos marcados.')
    expect(screen.getByLabelText(/Nombre/)).toHaveAttribute('aria-invalid', 'true')
  })

  it('en solo lectura no muestra el botón y los campos están deshabilitados', () => {
    render(<ClienteForm inicial={{ ...CLIENTE_VACIO, nombre: 'Agencia' }} onGuardar={vi.fn()} soloLectura />)
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Nombre/)).toBeDisabled()
  })
})
