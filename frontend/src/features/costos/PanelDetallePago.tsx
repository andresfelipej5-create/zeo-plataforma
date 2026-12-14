import { useState } from 'react'
import { Link } from 'react-router'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Dialogo } from '../../components/Dialogo'
import { PanelLateral } from '../../components/PanelLateral'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useAnularPago } from './api'
import type { Pago } from './types'

interface Props {
  pago: Pago
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

/** Detalle de un pago a proveedor: qué costos cubrió. Un pago no se edita: si hubo un error se anula y se repite. */
export function PanelDetallePago({ pago, onCerrar, onListo }: Props) {
  const puedeAnular = usePermiso('costos.delete_pagoproveedor')
  const anular = useAnularPago()
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmar() {
    setError(null)
    try {
      await anular.mutateAsync(pago.id)
      onListo(
        `Se anuló el pago de ${formatoPesos(pago.valor)} a ${pago.proveedor_nombre}. ` +
          'Esos costos vuelven a aparecer como pendientes.',
      )
    } catch (e) {
      setError(erroresDeApi(e).general)
      setConfirmando(false)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={`Pago a ${pago.proveedor_nombre}`}
      subtitulo={`${formatoFecha(pago.fecha)} · ${formatoPesos(pago.valor)}`}
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        {!pago.activo && <Aviso tono="neutro">Este pago está anulado: no cuenta en los saldos.</Aviso>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-tinta-suave">Empresa</dt>
          <dd>{pago.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB'}</dd>
          <dt className="text-tinta-suave">Cuenta</dt>
          <dd>{pago.cuenta_nombre || '—'}</dd>
          <dt className="text-tinta-suave">Referencia</dt>
          <dd>{pago.referencia || '—'}</dd>
        </dl>
        <section aria-label="Qué cubrió">
          <h3 className="mb-2 font-semibold">Qué cubrió</h3>
          <ul className="divide-y divide-borde rounded-xl border border-borde">
            {pago.aplicaciones.map((a) => (
              <li key={a.costo} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  {a.proyecto ? (
                    <Link to={`/proyectos/${a.proyecto}`} className="text-acento hover:underline">
                      {[a.proyecto_cliente, a.proyecto_referencia].filter(Boolean).join(' · ')}
                    </Link>
                  ) : (
                    'Sin proyecto'
                  )}
                  <span className="block text-sm text-tinta-suave">
                    {[a.categoria_nombre, a.costo_descripcion].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="text-right tabular-nums">
                  {formatoPesos(a.valor)}
                  {Number(a.retencion_fuente ?? 0) + Number(a.retencion_ica ?? 0) > 0 && (
                    <span className="block text-sm text-tinta-suave">
                      + retuvo {formatoPesos(Number(a.retencion_fuente ?? 0) + Number(a.retencion_ica ?? 0))}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {pago.activo && puedeAnular && (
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
        Úsalo solo si el pago se registró mal. Los {pago.aplicaciones.length} costos que cubría vuelven a quedar por
        pagar. No se borra: queda en el historial como anulado.
      </Dialogo>
    </PanelLateral>
  )
}
