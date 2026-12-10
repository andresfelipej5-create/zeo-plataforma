import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { formatoPesos } from '../lib/formato'
import { Tabla, type Columna } from './Tabla'

interface Fila {
  id: number
  cliente: string
  valor: string
}

const FILAS: Fila[] = [
  { id: 1, cliente: 'Beta', valor: '1000.00' },
  { id: 2, cliente: 'Alfa', valor: '2500.50' },
]

/** Suma con centavos enteros para no usar float en dinero. */
function sumar(filas: Fila[]) {
  const centavos = filas.reduce((s, f) => s + Math.round(Number(f.valor) * 100), 0)
  return formatoPesos(centavos / 100)
}

const COLUMNAS: Columna<Fila>[] = [
  { clave: 'cliente', titulo: 'Cliente', render: (f) => f.cliente, valorOrden: (f) => f.cliente },
  { clave: 'valor', titulo: 'Valor', alinear: 'derecha', render: (f) => formatoPesos(f.valor), total: sumar },
]

describe('Tabla', () => {
  it('muestra las filas y el total al pie', () => {
    render(<Tabla columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} />)
    const pie = screen.getAllByRole('rowgroup')[2]
    expect(within(pie).getByText('Total')).toBeInTheDocument()
    expect(within(pie).getByText(/3\.501/)).toBeInTheDocument()
  })

  it('muestra el mensaje de vacío y no muestra totales', () => {
    render(<Tabla columnas={COLUMNAS} filas={[]} claveFila={(f) => f.id} vacio="Sin datos" />)
    expect(screen.getByText('Sin datos')).toBeInTheDocument()
    expect(screen.queryByText('Total')).not.toBeInTheDocument()
  })

  it('ordena al hacer clic en el encabezado', async () => {
    render(<Tabla columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} />)
    await userEvent.click(screen.getByRole('button', { name: 'Cliente' }))
    const filas = screen.getAllByRole('row').slice(1, 3)
    expect(filas.map((f) => within(f).getAllByRole('cell')[0].textContent)).toEqual(['Alfa', 'Beta'])
  })

  it('llama onFilaClick al hacer clic en una fila', async () => {
    const alHacerClic = vi.fn()
    render(<Tabla columnas={COLUMNAS} filas={FILAS} claveFila={(f) => f.id} onFilaClick={alHacerClic} />)
    await userEvent.click(screen.getByText('Alfa'))
    expect(alHacerClic).toHaveBeenCalledWith(FILAS[1])
  })
})
