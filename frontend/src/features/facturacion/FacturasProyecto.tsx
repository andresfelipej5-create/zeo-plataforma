import { useState } from 'react'
import { Boton } from '../../components/Boton'
import { notificar } from '../../components/notificar'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { aCentavos, restarDecimales, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { PanelMovimientos } from '../cartera/PanelMovimientos'
import { PanelRecaudo } from '../cartera/PanelRecaudo'
import { ESTADOS, textoDias, type Obligacion } from '../cartera/types'
import type { Proyecto } from '../proyectos/types'
import { useDocumentos } from './api'
import { aObligacion } from './obligacion'
import { PanelDocumento } from './PanelDocumento'
import { facturadoAlTrabajo } from './types'

/** En la ficha del proyecto: sus facturas, lo que ya pagó el cliente y lo que falta (E5, E6). */
export function FacturasProyecto({ proyecto }: { proyecto: Proyecto }) {
  const puedeVer = usePermiso('facturacion.view_documentocobro')
  const puedeRegistrar = usePermiso('facturacion.add_documentocobro')
  const puedeCobrar = usePermiso('recaudos.add_recaudo')
  const { data, isPending } = useDocumentos({ proyecto: proyecto.id }, puedeVer)
  const [registrando, setRegistrando] = useState(false)
  const [viendo, setViendo] = useState<Obligacion | null>(null)
  const [cobrando, setCobrando] = useState<number | null>(null)

  if (!puedeVer) return null
  const documentos = (data?.results ?? []).filter((d) => d.estado === 'EMITIDO')
  // Lo facturado a ESTE trabajo sale del reparto (D-26): una factura mensual puede cubrir varios trabajos.
  const facturado = sumarDecimales(documentos.map((d) => facturadoAlTrabajo(d, proyecto.id)))
  const total = sumarDecimales(documentos.map((d) => d.total))
  const saldo = sumarDecimales(documentos.map((d) => d.saldo))
  const sinFacturar = restarDecimales(proyecto.valor_neto, facturado)
  const hayConsolidadas = documentos.some((d) => d.reparto.length > 1)
  const nombre = [proyecto.cliente_nombre, proyecto.referencia].filter(Boolean).join(' · ')

  function listo(m: string) {
    setRegistrando(false)
    setViendo(null)
    setCobrando(null)
    notificar(m)
  }

  return (
    <section className="space-y-3 rounded-xl border border-borde bg-superficie p-5" aria-label="Facturas y pagos del cliente">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Facturas y pagos del cliente</h2>
        {puedeRegistrar && proyecto.estado !== 'CANCELADO' && (
          <Boton variante="secundario" onClick={() => setRegistrando(true)}>
            Registrar factura
          </Boton>
        )}
      </div>
      {isPending ? (
        <CargandoBloque filas={2} />
      ) : documentos.length === 0 ? (
        <p className="text-tinta-suave">Este trabajo todavía no tiene facturas registradas.</p>
      ) : (
        <>
          <p>
            Facturado {formatoPesos(total)}.{' '}
            {aCentavos(saldo) > 0n ? (
              <>
                Falta por cobrar <strong>{formatoPesos(saldo)}</strong>.
              </>
            ) : (
              'El cliente ya pagó todo.'
            )}
          </p>
          {hayConsolidadas && (
            <p className="text-sm text-tinta-suave">
              Alguna factura cubre también otros trabajos de este cliente: su total y lo que falta son de la factura
              completa. A este trabajo le corresponden {formatoPesos(facturado)} antes de IVA.
            </p>
          )}
          <ul className="divide-y divide-borde rounded-xl border border-borde">
            {documentos.map((d) => {
              const o = aObligacion(d)
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => setViendo(o)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-sutil"
                  >
                    <span>
                      <strong>{d.numero}</strong>
                      <span className="block text-sm text-tinta-suave">
                        {formatoFecha(d.fecha_emision)} · total {formatoPesos(d.total)}
                        {d.reparto.length > 1 &&
                          ` · cubre ${d.reparto.length} trabajos (a este: ${formatoPesos(facturadoAlTrabajo(d, proyecto.id))} antes de IVA)`}
                      </span>
                    </span>
                    <span className="text-right">
                      <Insignia tono={ESTADOS[o.estado].tono}>{textoDias(o.dias, o.estado)}</Insignia>
                      {aCentavos(d.saldo) > 0n && (
                        <span className="block text-sm tabular-nums">debe {formatoPesos(d.saldo)}</span>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {aCentavos(sinFacturar) > 0n && documentos.length > 0 && (
        <p className="text-sm text-tinta-suave">Quedan {formatoPesos(sinFacturar)} del trabajo sin facturar.</p>
      )}
      {registrando && (
        <PanelDocumento
          proyecto={{
            id: proyecto.id,
            nombre,
            empresa: proyecto.empresa,
            cliente: proyecto.cliente,
            valor_neto: aCentavos(sinFacturar) > 0n ? sinFacturar : proyecto.valor_neto,
          }}
          onCerrar={() => setRegistrando(false)}
          onListo={listo}
        />
      )}
      {viendo && (
        <PanelMovimientos
          obligacion={viendo}
          onCerrar={() => setViendo(null)}
          onPagar={
            puedeCobrar
              ? () => {
                  setCobrando(viendo.id)
                  setViendo(null)
                }
              : undefined
          }
          onListo={listo}
        />
      )}
      {cobrando !== null && (
        <PanelRecaudo
          cliente={{ id: proyecto.cliente, nombre: proyecto.cliente_nombre }}
          documento={cobrando}
          onCerrar={() => setCobrando(null)}
          onListo={listo}
        />
      )}
    </section>
  )
}
