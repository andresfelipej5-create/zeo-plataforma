import { Ayuda } from '../../components/Ayuda'
import { Esqueleto } from '../../components/Esqueleto'
import { formatoPesos } from '../../lib/formato'
import { usePuedeVerRentabilidad, useRentabilidadProyecto } from './api'
import { textoPorcentaje, tonoMargen } from './types'

const TEXTO_TONO = { peligro: 'text-peligro', alerta: 'text-alerta', exito: 'text-exito' }

/** Cuánto deja un trabajo, en su ficha: vendido, costos, ganancia y en qué se fueron los costos. */
export function RentabilidadProyecto({ proyectoId }: { proyectoId: number }) {
  const puedeVer = usePuedeVerRentabilidad()
  const { data, isPending, isError } = useRentabilidadProyecto(proyectoId, puedeVer)
  if (!puedeVer || isError) return null

  return (
    <section aria-label="Rentabilidad del trabajo" className="rounded-xl border border-borde bg-superficie p-5 shadow-tarjeta">
      <h2 className="mb-3 flex items-center gap-1 text-lg font-semibold">
        Cuánto deja
        <Ayuda sobre="Cuánto deja">
          Valor del trabajo antes de IVA menos los costos de proveedores registrados. Hasta que el trabajo esté
          realizado pueden llegar más costos.
        </Ayuda>
      </h2>
      {isPending ? (
        <Esqueleto className="h-20" />
      ) : (
        <>
          <dl className="space-y-1.5">
            <div className="flex justify-between gap-3">
              <dt className="text-tinta-suave">Vendido (antes de IVA)</dt>
              <dd className="tabular-nums">{formatoPesos(data.valor)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-tinta-suave">Costos de proveedores</dt>
              <dd className="tabular-nums">− {formatoPesos(data.costos)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-borde pt-1.5 font-semibold">
              <dt>{Number(data.margen) < 0 ? 'Pérdida' : 'Ganancia'}</dt>
              <dd className={`tabular-nums ${TEXTO_TONO[tonoMargen(data.margen, data.porcentaje)]}`}>
                {formatoPesos(data.margen)} · {textoPorcentaje(data.porcentaje)}
              </dd>
            </div>
          </dl>
          {data.por_concepto.length > 0 && (
            <p className="mt-3 text-sm text-tinta-suave">
              {data.por_concepto.map((c) => `${c.nombre} ${formatoPesos(c.costos)}`).join(' · ')}
            </p>
          )}
          {data.cancelado && <p className="mt-3 text-sm text-tinta-suave">Cancelado: no cuenta en la rentabilidad.</p>}
          {!data.cancelado && !data.completo && (
            <p className="mt-3 text-sm text-tinta-suave">Aún no está realizado: pueden llegar más costos.</p>
          )}
        </>
      )}
    </section>
  )
}
