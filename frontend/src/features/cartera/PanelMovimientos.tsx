import { useState } from 'react'
import { Link } from 'react-router'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos, restarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useConfirmarDeuda, useMovimientos } from './api'
import { DialogoAnular } from './DialogoAnular'
import { ESTADOS, TEXTOS_LADO, textoDias, type Obligacion } from './types'

interface Props {
  obligacion: Obligacion
  onCerrar: () => void
  /** Abrir el panel para registrar un pago (de un cliente o a un proveedor). */
  onPagar?: () => void
  onListo: (mensaje: string) => void
}

/** Historial de una factura o un costo: cuánto era, cada pago o abono, el saldo que quedó y qué falta (RF-69). */
export function PanelMovimientos({ obligacion: o, onCerrar, onPagar, onListo }: Props) {
  const { data, isPending } = useMovimientos(o.lado, o.id, o.origen)
  const deEgresos = o.origen === 'EGRESO'
  const t = TEXTOS_LADO[o.lado]
  const puedeAnular = usePermiso('facturacion.delete_documentocobro')
  const confirmarDeuda = useConfirmarDeuda()
  const puedeConfirmar = usePermiso('costos.change_costoproyecto')
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const estado = ESTADOS[o.estado]
  const vigentes = data?.movimientos.filter((m) => m.activo) ?? []

  async function seSigueDebiendo() {
    setError(null)
    try {
      await confirmarDeuda.mutateAsync(o.id)
      onListo(`Listo: ${o.descripcion} de ${o.tercero_nombre} vuelve a lo que se debe (${formatoPesos(o.saldo)}).`)
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={o.lado === 'COBRAR' ? `${o.documento} · ${o.tercero_nombre}` : `${o.descripcion} · ${o.tercero_nombre}`}
      subtitulo={`${deEgresos ? `Gasto de la empresa · ${o.proyecto_referencia}` : o.proyecto_referencia} · ${formatoFecha(o.fecha)}`}
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        <div className="flex flex-wrap items-center gap-2">
          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
          <span className="text-tinta-suave">{textoDias(o.dias, o.estado)}</span>
        </div>
        {o.por_confirmar && (
          <Aviso tono="alerta" titulo="Por confirmar">
            <p>
              El Excel lo daba por pagado, pero no hay un pago registrado que lo pruebe. Mientras tanto no suma en lo que
              se debe. ¿Ya se le pagó?
            </p>
            {(onPagar || puedeConfirmar) && (
              <div className="mt-3 flex flex-wrap gap-3">
                {onPagar && <Boton onClick={onPagar}>Sí: registrar el pago</Boton>}
                {puedeConfirmar && (
                  <Boton variante="secundario" onClick={() => void seSigueDebiendo()} cargando={confirmarDeuda.isPending}>
                    No: se le sigue debiendo
                  </Boton>
                )}
              </div>
            )}
          </Aviso>
        )}
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-fondo p-4 text-center">
          <div>
            <dt className="text-sm text-tinta-suave">Valor</dt>
            <dd className="font-semibold tabular-nums">{formatoPesos(o.total)}</dd>
          </div>
          <div>
            <dt className="text-sm text-tinta-suave">{o.lado === 'COBRAR' || deEgresos ? 'Pagado y retenido' : 'Pagado'}</dt>
            <dd className="font-semibold tabular-nums">{formatoPesos(o.pagado)}</dd>
          </div>
          <div>
            <dt className="text-sm text-tinta-suave">{t.saldo}</dt>
            <dd className="font-semibold tabular-nums">{formatoPesos(o.saldo)}</dd>
          </div>
        </dl>
        <p className="text-sm text-tinta-suave">
          {o.vencimiento ? `Vence el ${formatoFecha(o.vencimiento)}.` : 'Sin fecha de pago acordada.'}{' '}
          {o.proyecto ? (
            <Link to={`/proyectos/${o.proyecto}`} className="text-acento hover:underline">
              Ver el proyecto
            </Link>
          ) : deEgresos ? (
            <Link to="/egresos?vista=por-pagar" className="text-acento hover:underline">
              Ver en Egresos
            </Link>
          ) : null}
        </p>

        <section aria-label="Pagos">
          <h3 className="mb-2 font-semibold">Pagos y abonos</h3>
          {isPending ? (
            <CargandoBloque filas={3} />
          ) : !data || data.movimientos.length === 0 ? (
            <p className="text-tinta-suave">Todavía no tiene pagos.</p>
          ) : (
            <ol className="divide-y divide-borde rounded-xl border border-borde">
              {data.movimientos.map((m) => (
                <li key={`${m.id}-${m.fecha}`} className={`flex flex-wrap items-start justify-between gap-2 p-3 ${m.activo ? '' : 'opacity-60'}`}>
                  <span>
                    <strong>{formatoFecha(m.fecha)}</strong>
                    <span className="block text-sm text-tinta-suave">
                      {[m.cuenta, m.referencia].filter(Boolean).join(' · ') || 'Sin referencia'}
                      {aCentavos(m.retenciones) > 0n ? ` · retenciones ${formatoPesos(m.retenciones)}` : ''}
                    </span>
                    {!m.activo && <Insignia tono="neutro">Anulado</Insignia>}
                  </span>
                  <span className="text-right">
                    <span className={`block tabular-nums ${m.activo ? '' : 'line-through'}`}>{formatoPesos(m.valor)}</span>
                    {m.activo && (
                      <span className="block text-sm text-tinta-suave tabular-nums">
                        quedó {formatoPesos(m.saldo_despues)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {vigentes.length > 1 && (
            <p className="mt-2 text-sm text-tinta-suave">
              {vigentes.length} abonos · faltan {formatoPesos(restarDecimales(o.total, o.pagado))}.
            </p>
          )}
        </section>

        <div className="flex flex-wrap gap-3">
          {onPagar && !o.por_confirmar && aCentavos(o.saldo) > 0n && (
            <Boton onClick={onPagar}>{o.lado === 'COBRAR' ? 'Registrar pago del cliente' : 'Pagar'}</Boton>
          )}
          {o.lado === 'COBRAR' && puedeAnular && vigentes.length === 0 && (
            <Boton variante="enlace" className="text-peligro" onClick={() => setConfirmando(true)}>
              Anular esta factura
            </Boton>
          )}
        </div>
      </div>
      {o.lado === 'COBRAR' && (
        <DialogoAnular
          abierto={confirmando}
          documento={{ id: o.id, numero: o.documento, cliente: o.tercero }}
          onCancelar={() => setConfirmando(false)}
          onListo={onListo}
          onError={(m) => {
            setError(m)
            setConfirmando(false)
          }}
        />
      )}
    </PanelLateral>
  )
}
