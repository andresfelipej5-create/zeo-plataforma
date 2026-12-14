import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useEsCelular } from '../lib/useMedia'
import { CargandoAccesible, Esqueleto } from './Esqueleto'
import { EstadoVacio } from './EstadoVacio'
import { Icono } from './Icono'

export interface Columna<T> {
  clave: string
  titulo: string
  render: (fila: T) => ReactNode
  /** Dinero y números a la derecha (UX_UI.md §3). */
  alinear?: 'izquierda' | 'derecha' | 'centro'
  /** Si se define, la columna muestra un total al pie. */
  total?: (filas: T[]) => ReactNode
  /** Si se define, el encabezado permite ordenar las filas visibles. */
  valorOrden?: (fila: T) => string | number
}

interface Props<T> {
  columnas: Columna<T>[]
  filas: T[]
  claveFila: (fila: T) => string | number
  onFilaClick?: (fila: T) => void
  cargando?: boolean
  /** Texto (o contenido) cuando no hay filas. Un texto se muestra como estado vacío con icono. */
  vacio?: ReactNode
  /** Título accesible de la tabla. */
  titulo?: string
}

const ALINEACION = { izquierda: 'text-left', derecha: 'text-right tabular-nums', centro: 'text-center' }
const FILAS_ESQUELETO = 4

/**
 * Tabla de la plataforma: orden por encabezado, totales al pie, fila clicable (con teclado), esqueleto al cargar y
 * estado vacío. En el celular cada fila se vuelve una tarjeta (la primera columna es el título).
 */
export function Tabla<T>({
  columnas,
  filas,
  claveFila,
  onFilaClick,
  cargando = false,
  vacio = 'No hay registros.',
  titulo,
}: Props<T>) {
  const celular = useEsCelular()
  const [orden, setOrden] = useState<{ clave: string; asc: boolean } | null>(null)
  const columnaOrden = columnas.find((c) => c.clave === orden?.clave)
  const ordenadas =
    orden && columnaOrden?.valorOrden
      ? [...filas].sort((a, b) => {
          const va = columnaOrden.valorOrden!(a)
          const vb = columnaOrden.valorOrden!(b)
          const comparacion =
            typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es')
          return orden.asc ? comparacion : -comparacion
        })
      : filas
  const hayTotales = columnas.some((c) => c.total)
  const contenidoVacio =
    typeof vacio === 'string' ? (
      <EstadoVacio incrustado titulo={vacio} />
    ) : (
      // Un texto con enlace también lleva el aire del estado vacío (antes quedaba pegado al borde de la tabla).
      <div className="px-4 py-10 text-center text-tinta-suave">{vacio}</div>
    )

  function ordenarPor(clave: string) {
    setOrden((o) => (o?.clave === clave ? { clave, asc: !o.asc } : { clave, asc: true }))
  }

  function propsFila(fila: T) {
    return onFilaClick
      ? {
          onClick: () => onFilaClick(fila),
          onKeyDown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onFilaClick(fila)
            }
          },
          tabIndex: 0,
        }
      : {}
  }

  if (celular) {
    const [principal, ...resto] = columnas
    return (
      <div className="space-y-2" aria-label={titulo} role="list">
        {cargando && (
          <>
            <CargandoAccesible />
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-borde bg-superficie p-4">
                <Esqueleto className="h-4 w-2/3" />
                <Esqueleto className="h-3 w-1/2" />
              </div>
            ))}
          </>
        )}
        {!cargando && ordenadas.length === 0 && (
          <div className="rounded-xl border border-borde bg-superficie">{contenidoVacio}</div>
        )}
        {!cargando &&
          ordenadas.map((fila) => (
            <div
              key={claveFila(fila)}
              role="listitem"
              {...propsFila(fila)}
              className={`rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta ${
                onFilaClick ? 'cursor-pointer transition-colors active:bg-sutil' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">{principal.render(fila)}</div>
                {onFilaClick && <Icono nombre="flecha-derecha" className="mt-0.5 size-4 text-tinta-tenue" />}
              </div>
              {resto.length > 0 && (
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                  {resto.map((c) => {
                    const valor = c.render(fila)
                    // Un dato vacío (p. ej. «Acciones» de una factura ya pagada) no deja su etiqueta sola.
                    if (valor === null || valor === undefined || valor === false || valor === '') return null
                    return (
                      <div key={c.clave} className="contents">
                        <dt className="text-tinta-suave">{c.titulo}</dt>
                        <dd className="min-w-0 text-right tabular-nums">{valor}</dd>
                      </div>
                    )
                  })}
                </dl>
              )}
            </div>
          ))}
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-borde bg-superficie shadow-tarjeta">
      <table className="w-full border-collapse text-[0.9375rem]">
        {titulo && <caption className="sr-only">{titulo}</caption>}
        <thead>
          <tr className="border-b border-borde bg-sutil">
            {columnas.map((c) => {
              const alineacion = ALINEACION[c.alinear ?? 'izquierda']
              const activo = orden?.clave === c.clave
              return (
                <th
                  key={c.clave}
                  scope="col"
                  className={`px-4 py-2.5 text-xs font-semibold tracking-wide whitespace-nowrap text-tinta-suave uppercase ${alineacion}`}
                  aria-sort={activo ? (orden.asc ? 'ascending' : 'descending') : undefined}
                >
                  {c.valorOrden ? (
                    <button
                      type="button"
                      className={`group inline-flex items-center gap-1 rounded uppercase transition-colors hover:text-tinta ${
                        activo ? 'text-tinta' : ''
                      } ${c.alinear === 'derecha' ? 'flex-row-reverse' : ''}`}
                      onClick={() => ordenarPor(c.clave)}
                    >
                      {c.titulo}
                      <Icono
                        nombre={activo ? (orden.asc ? 'flecha-arriba' : 'flecha-abajo') : 'ordenar'}
                        className={`size-3.5 transition-opacity ${activo ? 'opacity-100' : 'opacity-0 group-hover:opacity-60'}`}
                      />
                    </button>
                  ) : (
                    c.titulo
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {cargando &&
            Array.from({ length: FILAS_ESQUELETO }, (_, i) => (
              <tr key={`cargando-${i}`} className="border-b border-borde last:border-b-0">
                {columnas.map((c, j) => (
                  <td key={c.clave} className="px-4 py-3.5">
                    {i === 0 && j === 0 && <CargandoAccesible />}
                    <Esqueleto
                      className={`h-3.5 ${c.alinear === 'derecha' ? 'ml-auto w-20' : j === 0 ? 'w-3/4' : 'w-1/2'}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          {!cargando && ordenadas.length === 0 && (
            <tr>
              <td colSpan={columnas.length}>{contenidoVacio}</td>
            </tr>
          )}
          {!cargando &&
            ordenadas.map((fila) => (
              <tr
                key={claveFila(fila)}
                className={`border-b border-borde transition-colors duration-100 last:border-b-0 ${
                  onFilaClick
                    ? 'cursor-pointer hover:bg-sutil focus-visible:bg-acento-suave/50 focus-visible:outline-none'
                    : ''
                }`}
                {...propsFila(fila)}
              >
                {columnas.map((c) => (
                  <td key={c.clave} className={`px-4 py-3 ${ALINEACION[c.alinear ?? 'izquierda']}`}>
                    {c.render(fila)}
                  </td>
                ))}
              </tr>
            ))}
        </tbody>
        {hayTotales && !cargando && ordenadas.length > 0 && (
          <tfoot>
            <tr className="border-t border-borde-fuerte bg-sutil font-semibold">
              {columnas.map((c, i) => (
                <td key={c.clave} className={`px-4 py-3 ${ALINEACION[c.alinear ?? 'izquierda']}`}>
                  {c.total ? c.total(ordenadas) : i === 0 ? 'Total' : null}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}
