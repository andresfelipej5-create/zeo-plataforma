import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { CampoDinero } from './CampoDinero'

function Envoltura({ inicial = '', onCambio }: { inicial?: string; onCambio: (v: string) => void }) {
  const [valor, setValor] = useState(inicial)
  return (
    <CampoDinero
      etiqueta="Valor"
      valor={valor}
      onCambio={(v) => {
        setValor(v)
        onCambio(v)
      }}
    />
  )
}

describe('CampoDinero', () => {
  it('muestra 1.234.567 y entrega "1234567.00"', async () => {
    const onCambio = vi.fn()
    render(<Envoltura onCambio={onCambio} />)
    await userEvent.type(screen.getByLabelText('Valor'), '1234567')
    expect(screen.getByLabelText('Valor')).toHaveValue('1.234.567')
    expect(onCambio).toHaveBeenLastCalledWith('1234567.00')
  })

  it('acepta centavos con coma', async () => {
    const onCambio = vi.fn()
    render(<Envoltura onCambio={onCambio} />)
    await userEvent.type(screen.getByLabelText('Valor'), '42938,7')
    expect(screen.getByLabelText('Valor')).toHaveValue('42.938,7')
    expect(onCambio).toHaveBeenLastCalledWith('42938.70')
  })

  it('muestra el valor inicial que viene de la API', () => {
    render(<Envoltura inicial="4445000.00" onCambio={vi.fn()} />)
    expect(screen.getByLabelText('Valor')).toHaveValue('4.445.000')
  })

  it('al borrar todo entrega vacío', async () => {
    const onCambio = vi.fn()
    render(<Envoltura inicial="500.00" onCambio={onCambio} />)
    await userEvent.clear(screen.getByLabelText('Valor'))
    expect(onCambio).toHaveBeenLastCalledWith('')
  })
})
