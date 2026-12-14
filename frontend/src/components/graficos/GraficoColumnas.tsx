import { useId, useState, type ReactNode } from 'react'
import { useMedia } from '../../lib/useMedia'
import { Ayuda } from '../Ayuda'
import { escalaBonita } from './escala'

export interface SerieColumnas {
  clave: string
  nombre: string
  /** Color CSS (un token: `var(--color-serie-cobrar)`). */
  color: string
  valores: number[]
}

interface Props {
  titulo: string
  categorias: string[]
  /** Nombre largo de cada categoría (para el detalle y la tabla). */
  categoriasLargas?: string[]
  series: SerieColumnas[]
  formato: (n: number) => string
  formatoCorto: (n: number) => string
  /** Filas extra solo para la tabla (p. ej. facturado y costos causados). */
  extraTabla?: { nombre: string; valores: number[] }[]
  /** Explicación del gráfico: va en un ⓘ junto al título (UX_UI.md §7). */
  ayuda?: ReactNode
}

/** En el celular el dibujo es más angosto: así los textos del eje no se encogen hasta no poder leerse. */
const MEDIDAS = { normal: { ancho: 640, izq: 64 }, angosto: { ancho: 360, izq: 52 } }
const ALTO = 240
const ABAJO = 28
const ARRIBA = 12
const RADIO = 4

/** Ruta de una columna con las esquinas de arriba redondeadas, apoyada en la base. */
function columna(x: number, y: number, ancho: number, alto: number) {
  if (alto <= 0) return ''
  const r = Math.min(RADIO, alto, ancho / 2)
  return `M${x},${y + alto}V${y + r}Q${x},${y} ${x + r},${y}H${x + ancho - r}Q${x + ancho},${y} ${x + ancho},${y + r}V${y + alto}Z`
}

/**
 * Columnas agrupadas (un eje, una escala). Leyenda arriba, detalle del mes al pasar o tocar, y tabla con las cifras
 * (la información nunca depende solo del color).
 */
export function GraficoColumnas({ titulo, categorias, categoriasLargas, series, formato, formatoCorto, extraTabla = [], ayuda }: Props) {
  const id = useId()
  const { ancho: ANCHO, izq: IZQ } = MEDIDAS[useMedia('(max-width: 639px)') ? 'angosto' : 'normal']
  const [activa, setActiva] = useState<number | null>(null)
  const maximo = Math.max(0, ...series.flatMap((s) => s.valores))
  const { tope, marcas } = escalaBonita(maximo)
  const alto = ALTO - ABAJO - ARRIBA
  const y = (v: number) => ARRIBA + alto - (tope ? (v / tope) * alto : 0)
  const anchoGrupo = (ANCHO - IZQ) / Math.max(categorias.length, 1)
  const anchoBarra = Math.min(28, (anchoGrupo * 0.7) / series.length)
  const elegida = activa ?? categorias.length - 1
  const nombre = (i: number) => categoriasLargas?.[i] ?? categorias[i]

  return (
    <figure className="space-y-3" aria-labelledby={`${id}-t`}>
      <figcaption id={`${id}-t`} className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1">
          <span className="font-semibold">{titulo}</span>
          {ayuda && <Ayuda sobre={titulo}>{ayuda}</Ayuda>}
        </span>
        <span className="flex flex-wrap gap-4 text-sm text-tinta-suave" aria-hidden="true">
          {series.map((s) => (
            <span key={s.clave} className="inline-flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-sm" style={{ background: s.color }} />
              {s.nombre}
            </span>
          ))}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} className="w-full" role="img" aria-label={`${titulo}. Las cifras están en la tabla de abajo.`}>
        {marcas.map((m) => (
          <g key={m}>
            <line x1={IZQ} x2={ANCHO} y1={y(m)} y2={y(m)} className="stroke-borde" strokeWidth={1} />
            <text x={IZQ - 8} y={y(m) + 4} textAnchor="end" className="fill-tinta-suave text-xs tabular-nums">
              {formatoCorto(m)}
            </text>
          </g>
        ))}
        {categorias.map((cat, i) => {
          const x0 = IZQ + i * anchoGrupo
          const inicio = x0 + (anchoGrupo - (anchoBarra + 2) * series.length + 2) / 2
          return (
            <g
              key={cat + i}
              onMouseEnter={() => setActiva(i)}
              onMouseLeave={() => setActiva(null)}
              onClick={() => setActiva(i)}
              className="cursor-pointer"
            >
              <rect x={x0} y={ARRIBA} width={anchoGrupo} height={alto} className={elegida === i && activa !== null ? 'fill-fondo' : 'fill-transparent'} />
              {series.map((s, j) => {
                const v = s.valores[i] ?? 0
                return (
                  <path key={s.clave} d={columna(inicio + j * (anchoBarra + 2), y(v), anchoBarra, y(0) - y(v))} style={{ fill: s.color }}>
                    <title>{`${nombre(i)} · ${s.nombre}: ${formato(v)}`}</title>
                  </path>
                )
              })}
              <text x={x0 + anchoGrupo / 2} y={ALTO - 8} textAnchor="middle" className={`text-[12px] ${elegida === i ? 'fill-tinta font-semibold' : 'fill-tinta-suave'}`}>
                {cat}
              </text>
            </g>
          )
        })}
        <line x1={IZQ} x2={ANCHO} y1={y(0)} y2={y(0)} className="stroke-tinta-suave" strokeWidth={1} />
      </svg>
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-live="polite">
        <span className="font-medium capitalize">{nombre(elegida)}:</span>
        {series.map((s) => (
          <span key={s.clave}>
            {s.nombre} <strong className="tabular-nums">{formato(s.valores[elegida] ?? 0)}</strong>
          </span>
        ))}
      </p>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer text-acento">Ver las cifras en tabla</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-borde text-tinta-suave">
                <th className="py-1 pr-3 font-medium">Mes</th>
                {[...series, ...extraTabla].map((s) => (
                  <th key={s.nombre} className="py-1 pr-3 text-right font-medium">
                    {s.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {categorias.map((c, i) => (
                <tr key={c + i} className="border-b border-borde last:border-0">
                  <td className="py-1 pr-3 capitalize">{nombre(i)}</td>
                  {[...series, ...extraTabla].map((s) => (
                    <td key={s.nombre} className="py-1 pr-3 text-right tabular-nums">
                      {formato(s.valores[i] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
