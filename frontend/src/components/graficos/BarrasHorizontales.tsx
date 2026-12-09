import type { ReactNode } from 'react'

export interface FilaBarra {
  clave: string | number
  etiqueta: string
  valor: number
  /** Texto con el valor ya formateado (siempre visible). */
  texto: string
  /** Línea secundaria (p. ej. "3 facturas · 45 días de mora"). */
  detalle?: ReactNode
  color: string
}

interface Props {
  titulo: string
  filas: FilaBarra[]
  /** Tocar una fila lleva al detalle (drill-down). */
  onElegir?: (fila: FilaBarra) => void
  elegida?: string | number | null
  vacio?: string
}

/**
 * Barras horizontales para rankings y edades de cartera: nombre y valor siempre escritos, la barra solo compara.
 * Cada fila es un botón cuando se puede tocar.
 */
export function BarrasHorizontales({ titulo, filas, onElegir, elegida, vacio = 'Nada por mostrar.' }: Props) {
  const maximo = Math.max(0, ...filas.map((f) => f.valor))
  if (filas.length === 0) return <p className="text-tinta-suave">{vacio}</p>
  return (
    <ul className="space-y-1" aria-label={titulo}>
      {filas.map((f) => {
        const ancho = maximo > 0 ? Math.max((f.valor / maximo) * 100, f.valor > 0 ? 1.5 : 0) : 0
        const contenido = (
          <span className="block w-full">
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate text-left font-medium">{f.etiqueta}</span>
              <span className="shrink-0 tabular-nums">{f.texto}</span>
            </span>
            <span className="mt-1 block h-2.5 w-full rounded-full bg-fondo" aria-hidden="true">
              <span className="block h-full rounded-full" style={{ width: `${ancho}%`, background: f.color }} />
            </span>
            {f.detalle && <span className="mt-1 block text-left text-sm text-tinta-suave">{f.detalle}</span>}
          </span>
        )
        return (
          <li key={f.clave}>
            {onElegir ? (
              <button
                type="button"
                onClick={() => onElegir(f)}
                aria-pressed={elegida === f.clave}
                className={`w-full rounded-lg px-2 py-2 hover:bg-sutil focus-visible:outline-2 focus-visible:outline-acento ${elegida === f.clave ? 'bg-fondo' : ''}`}
              >
                {contenido}
              </button>
            ) : (
              <div className="px-2 py-2">{contenido}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
