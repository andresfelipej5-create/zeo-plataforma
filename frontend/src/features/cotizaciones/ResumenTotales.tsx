import { formatoPesos } from '../../lib/formato'

export interface DatosResumen {
  pct_iva: string
  pct_rte_fte: string
  pct_rte_ica: string
  subtotal: string
  valor_rte_fte: string
  valor_rte_ica: string
  total_antes_iva: string
  valor_iva: string
  total: string
  costo_estimado: string
  margen_esperado: string
  items_sin_costo: number
}

/** "0.19000" → "19 %"; "0.00966" → "0,966 %". Solo para mostrar. */
function porcentaje(fraccion: string) {
  const valor = Number(fraccion) * 100
  return `${valor.toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`
}

function Fila({ etiqueta, valor, fuerte = false }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1.5 ${fuerte ? 'text-lg font-semibold' : ''}`}>
      <dt className={fuerte ? '' : 'text-tinta-suave'}>{etiqueta}</dt>
      <dd className="tabular-nums">{formatoPesos(valor)}</dd>
    </div>
  )
}

interface Props {
  datos: DatosResumen | undefined
  sumarRetenciones: boolean
  /** Muestra "Calculando…" mientras llega la vista previa. */
  calculando?: boolean
}

/** Totales calculados por el servidor + costo y margen esperado (lado de costo de los ítems). */
export function ResumenTotales({ datos, sumarRetenciones, calculando = false }: Props) {
  if (!datos) {
    return <p className="text-tinta-suave">{calculando ? 'Calculando…' : 'Agregue ítems para ver los totales.'}</p>
  }
  const margenPct =
    Number(datos.subtotal) > 0 ? `${Math.round((Number(datos.margen_esperado) / Number(datos.subtotal)) * 100)} %` : '—'
  const iva = Number(datos.pct_iva) > 0
  return (
    <div aria-live="polite" className={calculando ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
      <dl className="divide-y divide-borde">
        <Fila etiqueta="Subtotal" valor={datos.subtotal} />
        {sumarRetenciones && (
          <>
            <Fila etiqueta={`+ Rte. fuente ${porcentaje(datos.pct_rte_fte)}`} valor={datos.valor_rte_fte} />
            <Fila etiqueta={`+ Rte. ICA ${porcentaje(datos.pct_rte_ica)}`} valor={datos.valor_rte_ica} />
            <Fila etiqueta="Total antes de IVA" valor={datos.total_antes_iva} />
          </>
        )}
        <Fila etiqueta={iva ? `IVA ${porcentaje(datos.pct_iva)}` : 'IVA (no aplica)'} valor={datos.valor_iva} />
        <Fila etiqueta="Total" valor={datos.total} fuerte />
      </dl>
      <div className="mt-4 rounded-lg bg-fondo p-3 text-sm">
        <p className="mb-1 font-medium">Ganancia esperada · solo para ZËO</p>
        <div className="flex justify-between">
          <span className="text-tinta-suave">Lo que se paga a proveedores</span>
          <span className="tabular-nums">{formatoPesos(datos.costo_estimado)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-tinta-suave">Ganancia</span>
          <span className="font-semibold tabular-nums">
            {formatoPesos(datos.margen_esperado)} · {margenPct}
          </span>
        </div>
        {datos.items_sin_costo > 0 && Number(datos.total) > 0 && (
          <p className="mt-1 text-alerta">
            {datos.items_sin_costo === 1
              ? '1 ítem todavía no tiene costo: la ganancia puede ser menor.'
              : `${datos.items_sin_costo} ítems todavía no tienen costo: la ganancia puede ser menor.`}
          </p>
        )}
      </div>
    </div>
  )
}
