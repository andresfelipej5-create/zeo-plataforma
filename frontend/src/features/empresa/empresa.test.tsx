import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CLAVE_ALMACENAMIENTO, parametroEmpresa, useEmpresa } from './EmpresaContext'
import { EmpresaProvider } from './EmpresaProvider'
import { SelectorEmpresa } from './SelectorEmpresa'

function EmpresaActual() {
  const { empresa } = useEmpresa()
  return <p data-testid="actual">{empresa}</p>
}

function montar() {
  return render(
    <EmpresaProvider>
      <SelectorEmpresa />
      <EmpresaActual />
    </EmpresaProvider>,
  )
}

describe('filtro de empresa', () => {
  beforeEach(() => localStorage.clear())

  it('empieza en Ambas', () => {
    montar()
    expect(screen.getByTestId('actual')).toHaveTextContent('AMBAS')
    expect(screen.getByRole('radio', { name: 'Ambas' })).toHaveAttribute('aria-checked', 'true')
  })

  it('cambia y recuerda la empresa al recargar', async () => {
    const { unmount } = montar()
    await userEvent.click(screen.getByRole('radio', { name: 'JB' }))
    expect(screen.getByTestId('actual')).toHaveTextContent('JB')
    expect(localStorage.getItem(CLAVE_ALMACENAMIENTO)).toBe('JB')
    unmount()
    montar()
    expect(screen.getByTestId('actual')).toHaveTextContent('JB')
  })

  it('ignora un valor guardado inválido', () => {
    localStorage.setItem(CLAVE_ALMACENAMIENTO, 'OTRA')
    montar()
    expect(screen.getByTestId('actual')).toHaveTextContent('AMBAS')
  })

  it('arma el parámetro de la API', () => {
    expect(parametroEmpresa('ZEO')).toEqual({ empresa: 'ZEO' })
    expect(parametroEmpresa('AMBAS')).toEqual({})
  })
})
