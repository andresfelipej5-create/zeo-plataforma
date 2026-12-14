import { useId, useState, type ReactNode } from 'react'
import { useMedia } from '../lib/useMedia'
import { Icono } from './Icono'

/**
 * Barra de filtros de una lista (mes, estado, búsqueda…): siempre arriba de los datos, en una tarjeta. Los filtros se
 * aplican solos al cambiar (sin botón «Buscar», UX_UI.md §4). `className` define la cuadrícula de los campos.
 *
 * En el celular los campos quedan plegados detrás de «Buscar y filtrar» (con cuántos filtros hay puestos), para que
 * la lista se vea de una vez sin tener que bajar por tres o cuatro campos (T-66).
 */
export function BarraFiltros({
  children,
  className = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4',
  pie,
  activos = 0,
}: {
  children: ReactNode
  className?: string
  /** Debajo de los campos: etiquetas de filtros activos, fechas personalizadas… */
  pie?: ReactNode
  /** Cuántos filtros están puestos (se muestra en el celular con los campos plegados). */
  activos?: number
}) {
  const celular = useMedia('(max-width: 639px)')
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  const plegada = celular && !abierta

  return (
    <section
      aria-label="Filtros"
      className="mb-6 space-y-3 rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta max-sm:p-0"
    >
      {celular && (
        <button
          type="button"
          aria-expanded={abierta}
          aria-controls={id}
          onClick={() => setAbierta((v) => !v)}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-4 text-left font-medium"
        >
          <Icono nombre="filtros" className="size-[1.125rem] text-tinta-suave" />
          <span className="flex-1">Buscar y filtrar</span>
          {activos > 0 && (
            <span className="rounded-full bg-acento px-2 py-0.5 text-xs font-semibold text-sobre-acento">
              {activos} {activos === 1 ? 'activo' : 'activos'}
            </span>
          )}
          <Icono
            nombre="flecha-abajo"
            className={`size-[1.125rem] text-tinta-suave transition-transform ${abierta ? 'rotate-180' : ''}`}
          />
        </button>
      )}
      <div id={id} hidden={plegada} className={celular ? 'space-y-3 px-4 pb-4' : 'space-y-3'}>
        <div className={`items-end ${className}`}>{children}</div>
        {pie}
      </div>
    </section>
  )
}
