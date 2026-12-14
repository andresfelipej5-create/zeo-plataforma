import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Ayuda } from './Ayuda'
import { CampoTexto } from './CampoTexto'
import { PanelLateral } from './PanelLateral'

test('se abre al tocar, se cierra con la ✕ y con Escape', async () => {
  render(<Ayuda sobre="Valor">Lo que cobra el proveedor.</Ayuda>)
  const boton = screen.getByRole('button', { name: 'Ayuda' })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await userEvent.click(boton)
  expect(screen.getByRole('dialog', { name: 'Ayuda: Valor' })).toHaveTextContent('Lo que cobra el proveedor.')
  expect(boton).toHaveAttribute('aria-expanded', 'true')

  await userEvent.click(screen.getByRole('button', { name: 'Cerrar la ayuda' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await userEvent.click(boton)
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('Escape cierra la ayuda pero no el panel donde está', async () => {
  const onCerrar = vi.fn()
  render(
    <PanelLateral abierto titulo="Registrar" onCerrar={onCerrar}>
      <Ayuda sobre="Retención">Baja lo que se debe.</Ayuda>
    </PanelLateral>,
  )
  await userEvent.click(screen.getByRole('button', { name: 'Ayuda' }))
  expect(screen.getByText('Baja lo que se debe.')).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByText('Baja lo que se debe.')).not.toBeInTheDocument()
  expect(onCerrar).not.toHaveBeenCalled()
})

test('en un campo, la ayuda no estorba la etiqueta y sigue llegando a los lectores de pantalla', () => {
  render(<CampoTexto etiqueta="Nombre" ayuda="Como lo conocen en ZËO." nota="Se calcula solo" />)
  const campo = screen.getByLabelText(/Nombre/)
  expect(campo).toHaveAccessibleDescription('Se calcula solo Como lo conocen en ZËO.')
  // La nota se ve; la ayuda queda en el ⓘ.
  expect(screen.getByText('Se calcula solo')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Ayuda' })).toBeInTheDocument()
})
