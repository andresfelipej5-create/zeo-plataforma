import type { ReactNode } from 'react'

/**
 * Barra de filtros de una lista (mes, estado, búsqueda…): siempre arriba de los datos, en una tarjeta. Los filtros se
 * aplican solos al cambiar (sin botón «Buscar», UX_UI.md §4). `className` define la cuadrícula de los campos.
 */
export function BarraFiltros({
  children,
  className = 'grid gap-3 sm:grid-cols-2 lg:grid-cols-4',
  pie,
}: {
  children: ReactNode
  className?: string
  /** Debajo de los campos: etiquetas de filtros activos, fechas personalizadas… */
  pie?: ReactNode
}) {
  return (
    <section aria-label="Filtros" className="mb-6 space-y-3 rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className={`items-end ${className}`}>{children}</div>
      {pie}
    </section>
  )
}
