import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BarraFiltros } from './BarraFiltros'
import { EncabezadoPagina } from './EncabezadoPagina'

function simularPantalla(celular: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((consulta: string) => ({
      matches: celular && consulta.includes('max-width'),
      media: consulta,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('BarraFiltros', () => {
  it('en el computador muestra los campos de una vez, sin botón para desplegar', () => {
    simularPantalla(false)
    render(
      <BarraFiltros activos={1}>
        <label>
          Buscar <input />
        </label>
      </BarraFiltros>,
    )
    expect(screen.getByLabelText('Buscar')).toBeVisible()
    expect(screen.queryByRole('button', { name: /Buscar y filtrar/ })).not.toBeInTheDocument()
  })

  it('en el celular pliega los campos, dice cuántos filtros hay puestos y los abre al tocar', async () => {
    simularPantalla(true)
    render(
      <BarraFiltros activos={2}>
        <label>
          Buscar <input />
        </label>
      </BarraFiltros>,
    )
    const boton = screen.getByRole('button', { name: /Buscar y filtrar/ })
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(boton).toHaveTextContent('2 activos')
    expect(screen.queryByLabelText('Buscar')).not.toBeVisible()
    await userEvent.click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('Buscar')).toBeVisible()
  })
})

describe('EncabezadoPagina', () => {
  it('el resumen (estado del registro) queda a la vista, no escondido en el ⓘ', () => {
    render(<EncabezadoPagina titulo="Un trabajo" descripcion="Para qué sirve" resumen={<span>Programado</span>} />)
    expect(screen.getByText('Programado')).toBeVisible()
    expect(screen.queryByText('Para qué sirve')).not.toBeInTheDocument()
  })
})
