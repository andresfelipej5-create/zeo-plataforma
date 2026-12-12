import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Dialogo } from '../../components/Dialogo'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import type { Recaudo } from '../facturacion/types'
import { useAnularRecaudo } from './api'

interface Props {
  recaudo: Recaudo
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

/** Detalle de un pago de un cliente: qué facturas cubrió y cuánto retuvo. No se edita: si hubo un error se anula. */
export function PanelDetalleRecaudo({ recaudo: r, onCerrar, onListo }: Props) {
  const puedeAnular = usePermiso('recaudos.delete_recaudo')
  const anular = useAnularRecaudo()
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    setError(null)
    try {
      await anular.mutateAsync(r.id)
      onListo(`Se anuló el pago de ${formatoPesos(r.valor_recibido)} de ${r.cliente_nombre}. Esas facturas vuelven a quedar pendientes.`)
    } catch (e) {
      setError(erroresDeApi(e).general)
      setConfirmando(false)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={`Pago de ${r.cliente_nombre}`}
      subtitulo={`${formatoFecha(r.fecha)} · ${formatoPesos(r.valor_recibido)}`}
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        {!r.activo && <Aviso tono="neutro">Este pago está anulado: no cuenta en los saldos.</Aviso>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-tinta-suave">Empresa</dt>
          <dd>{r.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB'}</dd>
          <dt className="text-tinta-suave">Cómo pagó</dt>
          <dd>{r.cuenta_nombre ? `Banco · ${r.cuenta_nombre}` : r.medio_nombre}</dd>
          <dt className="text-tinta-suave">Referencia</dt>
          <dd>{r.referencia || '—'}</dd>
        </dl>
        <section aria-label="Qué pagó">
          <h3 className="mb-2 font-semibold">Qué pagó</h3>
          <ul className="divide-y divide-borde rounded-xl border border-borde">
            {r.aplicaciones.map((a) => {
              const retenido = sumarDecimales([a.retencion_fuente, a.retencion_ica, a.otras_deducciones])
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span>
                    <strong>{a.documento_numero || 'Sin factura'}</strong>
                    <span className="block text-sm text-tinta-suave">{a.proyecto_referencia}</span>
                  </span>
                  <span className="text-right tabular-nums">
                    {formatoPesos(a.valor_aplicado)}
                    {aCentavos(retenido) > 0n && (
                      <span className="block text-sm text-tinta-suave">+ retuvo {formatoPesos(retenido)}</span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
        {r.activo && puedeAnular && (
          <Boton variante="enlace" className="text-peligro" onClick={() => setConfirmando(true)}>
            Anular este pago
          </Boton>
        )}
      </div>
      <Dialogo
        abierto={confirmando}
        titulo="¿Anular este pago?"
        textoConfirmar="Sí, anularlo"
        peligro
        cargando={anular.isPending}
        onCancelar={() => setConfirmando(false)}
        onConfirmar={() => void confirmar()}
      >
        Úsalo solo si el pago se registró mal. Las facturas que cubría vuelven a quedar pendientes. No se borra: queda en
        el historial como anulado.
      </Dialogo>
    </PanelLateral>
  )
}
