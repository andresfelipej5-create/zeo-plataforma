import type { ReactNode } from 'react'
import { Ayuda } from '../../components/Ayuda'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { ESTADO_OBLIGACION, GLOSARIO, diasHasta, textoDias } from './textos'
import type { Componente, Obligacion } from './types'

/** Caja de una sección del módulo (mismo estilo que Cartera y Rentabilidad). */
export function Seccion({
  titulo,
  ayuda,
  acciones,
  children,
  className = '',
}: {
  titulo: string
  ayuda?: ReactNode
  acciones?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-label={titulo} className={`rounded-xl border border-borde bg-superficie p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1 font-semibold">
          {titulo}
          {ayuda && <Ayuda sobre={titulo}>{ayuda}</Ayuda>}
        </h2>
        {acciones}
      </div>
      {children}
    </section>
  )
}

/** Marca visible de «por validar»: nunca se presenta un supuesto como hecho. */
export function PorValidar({ texto = 'Por validar' }: { texto?: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Insignia tono="alerta">{texto}</Insignia>
      <Ayuda sobre="Por validar">{GLOSARIO.por_validar}</Ayuda>
    </span>
  )
}

/** Monto con su etiqueta corta, para cifras dentro de un párrafo o una fila. */
export function Cifra({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string | null; fuerte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-tinta-suave">{etiqueta}</span>
      <span className={`tabular-nums ${fuerte ? 'font-semibold' : ''}`}>{valor === null ? '—' : formatoPesos(valor)}</span>
    </div>
  )
}

/** De dónde sale un valor: cada componente con su signo y su origen (trazabilidad). */
export function Desglose({ componentes }: { componentes: Componente[] }) {
  if (componentes.length === 0) return null
  return (
    <ul className="divide-y divide-borde rounded-lg border border-borde text-sm">
      {componentes.map((c, i) => (
        <li key={`${c.concepto}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2">
          <span>
            <span className={c.signo === '=' ? 'font-semibold' : ''}>
              {c.signo === '-' ? '− ' : c.signo === '=' ? '= ' : '+ '}
              {c.concepto}
            </span>
            {c.origen && <span className="block text-tinta-suave">{c.origen}</span>}
          </span>
          <span className={`tabular-nums ${c.signo === '=' ? 'font-semibold' : ''}`}>
            {c.valor === null ? 'Sin dato' : formatoPesos(c.valor)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function EstadoObligacion({ o }: { o: Pick<Obligacion, 'estado'> }) {
  const e = ESTADO_OBLIGACION[o.estado]
  return <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
}

/** Lista de obligaciones: lo que se ve de un vistazo es qué es, cuándo vence, cuánto y en qué estado está. */
export function ListaObligaciones({
  obligaciones,
  hoy,
  onElegir,
  vacio = 'No hay obligaciones en este periodo.',
}: {
  obligaciones: Obligacion[]
  hoy: string
  onElegir?: (o: Obligacion) => void
  vacio?: ReactNode
}) {
  if (obligaciones.length === 0) return <p className="text-tinta-suave">{vacio}</p>
  return (
    <ul className="divide-y divide-borde">
      {obligaciones.map((o) => {
        const dias = o.fecha_vencimiento ? diasHasta(o.fecha_vencimiento, hoy) : null
        const valor = Number(o.saldo) > 0 ? o.saldo : o.estimado
        const contenido = (
          <>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{o.nombre}</span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-tinta-suave">
                {o.fecha_vencimiento ? (
                  <span>
                    {formatoFecha(o.fecha_vencimiento)}
                    {dias !== null && o.estado !== 'PAGADA' && ` · ${textoDias(dias)}`}
                  </span>
                ) : (
                  <span>Sin fecha oficial todavía</span>
                )}
                <EstadoObligacion o={o} />
                {(o.estimado_por_validar || o.fecha_por_validar) && o.estado !== 'PAGADA' && (
                  <Insignia tono="alerta">Por validar</Insignia>
                )}
              </span>
            </span>
            <span className="text-right">
              <span className="block font-semibold tabular-nums">{valor === null ? 'Sin estimar' : formatoPesos(valor)}</span>
              {Number(o.pagado) > 0 && (
                <span className="block text-sm text-tinta-suave">Pagado {formatoPesos(o.pagado)}</span>
              )}
            </span>
            {onElegir && <Icono nombre="flecha-derecha" className="size-4 text-tinta-suave" />}
          </>
        )
        return (
          <li key={o.id}>
            {onElegir ? (
              <button
                type="button"
                onClick={() => onElegir(o)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left transition-colors hover:bg-hundido"
              >
                {contenido}
              </button>
            ) : (
              <div className="flex items-center gap-3 px-2 py-3">{contenido}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
