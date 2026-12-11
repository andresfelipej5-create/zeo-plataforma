import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuiaModulo } from './GuiaModulo'
import { MODULOS } from './modulos'

test('«Guía» abre la guía del módulo donde está la persona', async () => {
  const egresos = MODULOS.find((m) => m.ruta === '/egresos')!
  render(<GuiaModulo modulo={egresos} />)
  await userEvent.click(screen.getByRole('button', { name: 'Guía de Egresos' }))
  const panel = screen.getByRole('dialog', { name: 'Guía de Egresos' })
  expect(within(panel).getByText('Toque «Registrar egresos»')).toBeInTheDocument()
  expect(within(panel).getByText('¿El pago a un proveedor por un trabajo va aquí?')).toBeInTheDocument()
})

test('todo módulo construido tiene guía', () => {
  for (const m of MODULOS.filter((x) => x.construido)) {
    const { unmount } = render(<GuiaModulo modulo={m} />)
    expect(screen.getByRole('button', { name: `Guía de ${m.nombre}` })).toBeInTheDocument()
    unmount()
  }
})
