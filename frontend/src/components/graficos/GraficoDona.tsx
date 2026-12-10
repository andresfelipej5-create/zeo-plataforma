import { porcentaje } from './escala'

export interface PorcionDona {
  clave: string
  etiqueta: string
  valor: number
  color: string
}

interface Props {
  titulo: string
  porciones: PorcionDona[]
  formato: (n: number) => string
  /** Texto del centro (p. ej. el total). */
  centro: string
  /** Si se pasa, cada porción (y su fila de la leyenda) filtra la vista. */
  onElegir?: (clave: string) => void
  elegida?: string | null
}

const R = 70
const GROSOR = 22
const C = 2 * Math.PI * R

/**
 * Dona para pocas partes de un todo (estado de la cartera). La leyenda dice etiqueta, valor y porcentaje: nunca
 * depende solo del color. Tocar una parte filtra.
 */
export function GraficoDona({ titulo, porciones, formato, centro, onElegir, elegida }: Props) {
  const visibles = porciones.filter((p) => p.valor > 0)
  const total = visibles.reduce((s, p) => s + p.valor, 0)
  const largos = visibles.map((p) => (p.valor / total) * C)
  const inicios = largos.map((_, i) => largos.slice(0, i).reduce((s, l) => s + l, 0))
  const separacion = visibles.length > 1 ? 2 : 0

  return (
    <figure className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 180 180" className="size-40 shrink-0" role="img" aria-label={`${titulo}: ${centro}`}>
        <circle cx={90} cy={90} r={R} fill="none" className="stroke-fondo" strokeWidth={GROSOR} />
        {visibles.map((p, i) => {
          const largo = largos[i]
          const inicio = inicios[i]
          return (
            <circle
              key={p.clave}
              cx={90}
              cy={90}
              r={R}
              fill="none"
              stroke={p.color}
              strokeWidth={elegida === p.clave ? GROSOR + 6 : GROSOR}
              strokeDasharray={`${Math.max(largo - separacion, 0.5)} ${C}`}
              strokeDashoffset={-inicio}
              transform="rotate(-90 90 90)"
              className={onElegir ? 'cursor-pointer' : ''}
              onClick={onElegir ? () => onElegir(p.clave) : undefined}
            >
              <title>{`${p.etiqueta}: ${formato(p.valor)} (${porcentaje(p.valor, total)} %)`}</title>
            </circle>
          )
        })}
        <text x={90} y={86} textAnchor="middle" className="fill-tinta-suave text-[11px]">
          Total
        </text>
        <text x={90} y={104} textAnchor="middle" className="fill-tinta text-[15px] font-semibold">
          {centro}
        </text>
      </svg>
      <figcaption className="min-w-48 flex-1">
        <span className="sr-only">{titulo}</span>
        <ul className="space-y-1">
          {porciones.map((p) => {
            const contenido = (
              <>
                <span className="inline-block size-3 shrink-0 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
                <span className="flex-1 text-left">{p.etiqueta}</span>
                <span className="tabular-nums">{formato(p.valor)}</span>
                <span className="w-12 text-right text-sm text-tinta-suave tabular-nums">{porcentaje(p.valor, total)} %</span>
              </>
            )
            return (
              <li key={p.clave}>
                {onElegir ? (
                  <button
                    type="button"
                    aria-pressed={elegida === p.clave}
                    onClick={() => onElegir(p.clave)}
                    disabled={p.valor === 0}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 hover:bg-sutil disabled:opacity-50 disabled:hover:bg-transparent ${elegida === p.clave ? 'bg-fondo font-semibold' : ''}`}
                  >
                    {contenido}
                  </button>
                ) : (
                  <span className="flex min-h-9 items-center gap-2 px-2">{contenido}</span>
                )}
              </li>
            )
          })}
        </ul>
      </figcaption>
    </figure>
  )
}
