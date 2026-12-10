import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { FasesCotizacion } from './FasesCotizacion'
import type { Cotizacion, EstadoCotizacion } from './types'

function cotizacion(estado: EstadoCotizacion, proyecto: number | null = null): Cotizacion {
  return { estado, numero: 'ZEO-2026-0001', fecha_aprobacion: null, proyecto } as Cotizacion
}

function montar(estado: EstadoCotizacion, bloqueado = false, proyecto: number | null = null, onAjustar?: () => void) {
  const onAccion = vi.fn()
  render(
    <MemoryRouter>
      <FasesCotizacion
        cotizacion={cotizacion(estado, proyecto)}
        acciones={estado === 'BORRADOR' ? ['enviar', 'aprobar', 'rechazar'] : ['aprobar', 'rechazar']}
        onAccion={onAccion}
        onImprimir={vi.fn()}
        onAjustar={onAjustar}
        bloqueado={bloqueado}
        ocupado={false}
      />
    </MemoryRouter>,
  )
  return onAccion
}

describe('FasesCotizacion', () => {
  it('en borrador el siguiente paso es enviarla', async () => {
    const onAccion = montar('BORRADOR')
    await userEvent.click(screen.getByRole('button', { name: 'Ya la envié al cliente' }))
    expect(onAccion).toHaveBeenCalledWith('enviar')
    expect(screen.queryByRole('button', { name: 'La aprobó' })).not.toBeInTheDocument()
  })

  it('enviada: pregunta qué respondió el cliente', async () => {
    const onAccion = montar('ENVIADA')
    expect(screen.getByText('¿Qué respondió el cliente?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'La aprobó' }))
    expect(onAccion).toHaveBeenCalledWith('aprobar')
    await userEvent.click(screen.getByRole('button', { name: 'La rechazó' }))
    expect(onAccion).toHaveBeenCalledWith('rechazar')
  })

  it('aprobada: lleva a su proyecto', () => {
    montar('APROBADA', false, 12)
    expect(screen.getByRole('link', { name: 'Ver el proyecto' })).toHaveAttribute('href', '/proyectos/12')
  })

  it('aprobada: «Ajustar» crea una nueva versión (D-32)', async () => {
    const onAjustar = vi.fn()
    montar('APROBADA', false, 12, onAjustar)
    await userEvent.click(screen.getByRole('button', { name: 'Ajustar (nueva versión)' }))
    expect(onAjustar).toHaveBeenCalled()
  })

  it('reemplazada: explica que hay una versión más nueva y no muestra fases', () => {
    montar('REEMPLAZADA')
    expect(screen.getByText(/reemplazada/)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('con cambios sin guardar no deja enviarla', () => {
    montar('BORRADOR', true)
    expect(screen.getByRole('button', { name: 'Ya la envié al cliente' })).toBeDisabled()
    expect(screen.getByText(/guárdelos primero/)).toBeInTheDocument()
  })
})
