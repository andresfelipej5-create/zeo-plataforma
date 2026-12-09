import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SelectorBuscable, type OpcionBuscable } from './SelectorBuscable'

const OPCIONES: OpcionBuscable[] = [
  { valor: 1, etiqueta: 'Agencia Río', detalle: 'NIT 900000001-1' },
  { valor: 2, etiqueta: 'Productora Sol' },
  { valor: 3, etiqueta: 'Marca Luna' },
]

describe('SelectorBuscable', () => {
  it('busca sin importar tildes y selecciona con clic', async () => {
    const onCambio = vi.fn()
    render(<SelectorBuscable etiqueta="Cliente" opciones={OPCIONES} valor={null} onCambio={onCambio} />)
    await userEvent.type(screen.getByLabelText('Cliente'), 'rio')
    const opciones = screen.getAllByRole('option')
    expect(opciones).toHaveLength(1)
    await userEvent.click(opciones[0])
    expect(onCambio).toHaveBeenCalledWith(1, OPCIONES[0])
  })

  it('selecciona con el teclado', async () => {
    const onCambio = vi.fn()
    render(<SelectorBuscable etiqueta="Cliente" opciones={OPCIONES} valor={null} onCambio={onCambio} />)
    await userEvent.type(screen.getByLabelText('Cliente'), 'a{ArrowDown}{Enter}')
    // 'a' coincide con las tres; flecha abajo pasa a la segunda.
    expect(onCambio).toHaveBeenCalledWith(2, OPCIONES[1])
  })

  it('ofrece crear uno nuevo con el texto escrito', async () => {
    const onCrear = vi.fn()
    render(
      <SelectorBuscable etiqueta="Cliente" opciones={OPCIONES} valor={null} onCambio={vi.fn()} onCrear={onCrear} />,
    )
    await userEvent.type(screen.getByLabelText('Cliente'), 'Nueva Agencia')
    await userEvent.click(screen.getByRole('option', { name: /Crear «Nueva Agencia»/ }))
    expect(onCrear).toHaveBeenCalledWith('Nueva Agencia')
  })

  it('muestra la opción elegida y permite quitarla', async () => {
    const onCambio = vi.fn()
    render(<SelectorBuscable etiqueta="Cliente" opciones={OPCIONES} valor={3} onCambio={onCambio} />)
    expect(screen.getByLabelText('Cliente')).toHaveAttribute('placeholder', 'Marca Luna')
    await userEvent.click(screen.getByRole('button', { name: 'Quitar cliente' }))
    expect(onCambio).toHaveBeenCalledWith(null, null)
  })
})
