import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useMovimientos } from '../cartera/api'
import { DialogoAnular } from '../cartera/DialogoAnular'
import { useDocumento } from './api'
import { BarraCobro, EtiquetaEstadoFactura } from './EtiquetaFactura'
import { cobradoDe, estadoFactura, porcentajeCobrado, textoVencimiento } from './estadoFactura'
import { PagoFactura } from './PagoFactura'
import type { CuentaPorCobrar } from './types'

const NOMBRE_EMPRESA = { ZEO: 'ZËO', JB: 'JB' } as const

export type ModoDetalle = 'detalle' | 'pago'

interface Props {
  /** La fila de la lista: se muestra de una vez mientras llega el detalle completo. */
  factura: CuentaPorCobrar
  modoInicial?: ModoDetalle
  puedeCobrar: boolean
  puedeAnular: boolean
  onCerrar: () => void
  /** El cliente pagó varias facturas juntas: abrir el registro de pagos completo. */
  onVarias: (cliente: { id: number; nombre: string }) => void
  /** Se anuló: cerrar el panel con este mensaje. */
  onAnulada: (mensaje: string) => void
}

/**
 * Detalle de una factura sin salir de la lista (T-64): cliente, trabajos, valores, impuestos, saldo e historial de
 * pagos. «Registrar pago» abre el formulario en el mismo panel; al guardar vuelve al detalle con el saldo nuevo.
 */
export function DetalleFactura({ factura, modoInicial = 'detalle', puedeCobrar, puedeAnular, onCerrar, onVarias, onAnulada }: Props) {
  const { data } = useDocumento(factura.id, factura)
  const d = data ?? factura
  const movimientos = useMovimientos('COBRAR', d.id)
  const [modo, setModo] = useState<ModoDetalle>(modoInicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [anulando, setAnulando] = useState(false)
  const arriba = useRef<HTMLDivElement>(null)
  // Tras guardar el pago, el mensaje y el saldo nuevo quedan a la vista.
  useEffect(() => {
    if (aviso) arriba.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [aviso])
  const estado = estadoFactura(d)
  const vence = textoVencimiento(d, estado)
  const cobrado = cobradoDe(d)
  const sePuedeCobrar = puedeCobrar && d.estado === 'EMITIDO' && aCentavos(d.saldo) > 0n
  const pagosVigentes = movimientos.data?.movimientos.filter((m) => m.activo) ?? []
  const sePuedeAnular = puedeAnular && d.estado === 'EMITIDO' && movimientos.isSuccess && pagosVigentes.length === 0
  const trabajos = d.reparto?.length
    ? d.reparto
    : [{ proyecto: d.proyecto, proyecto_referencia: d.proyecto_referencia, proyecto_descripcion: d.proyecto_descripcion, valor: d.subtotal }]

  const pie =
    modo === 'detalle' && (sePuedeCobrar || sePuedeAnular) ? (
      <>
        {sePuedeAnular && (
          <Boton variante="enlace" className="mr-auto text-peligro" onClick={() => setAnulando(true)}>
            Anular esta factura
          </Boton>
        )}
        {sePuedeCobrar && (
          <Boton
            icono="mas"
            onClick={() => {
              setAviso(null)
              setModo('pago')
            }}
          >
            Registrar pago
          </Boton>
        )}
      </>
    ) : undefined

  return (
    <PanelLateral
      abierto
      ancho="extra"
      titulo={modo === 'pago' ? `Registrar pago · ${d.numero}` : d.numero}
      subtitulo={`${d.tipo_nombre} · ${NOMBRE_EMPRESA[d.empresa_codigo]} · ${d.cliente_nombre}`}
      onCerrar={onCerrar}
      pie={pie}
    >
      {modo === 'pago' ? (
        <PagoFactura
          key={d.id}
          factura={d}
          onCancelar={() => setModo('detalle')}
          onPagado={(m) => {
            setAviso(m)
            setModo('detalle')
          }}
          onVarias={() => onVarias({ id: d.cliente, nombre: d.cliente_nombre })}
        />
      ) : (
        <div ref={arriba} className="scroll-mt-6 space-y-6">
          {aviso && <Aviso tono="exito">{aviso}</Aviso>}
          {error && <Aviso tono="peligro">{error}</Aviso>}
          {estado === 'ANULADA' && <Aviso>Esta factura está anulada: no cuenta en lo que te deben.</Aviso>}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <EtiquetaEstadoFactura estado={estado} />
            {vence && <span className="text-tinta-suave">{vence}</span>}
          </div>

          <section aria-label="Saldo" className="space-y-3">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Cifra titulo="Total" valor={d.total} tachado={estado === 'ANULADA'} />
              <Cifra titulo="Cobrado" valor={cobrado} detalle={aCentavos(d.retenido) > 0n ? `incluye ${formatoPesos(d.retenido)} retenidos` : undefined} />
              <Cifra titulo="Falta por cobrar" valor={estado === 'ANULADA' ? '0' : d.saldo} destacada={estado !== 'ANULADA' && aCentavos(d.saldo) > 0n} />
            </dl>
            {estado !== 'ANULADA' && (
              <div className="flex items-center gap-3">
                <BarraCobro porcentaje={porcentajeCobrado(d)} className="flex-1" />
                <span className="text-sm text-tinta-suave tabular-nums">{Math.round(porcentajeCobrado(d))} % cobrado</span>
              </div>
            )}
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            <Bloque titulo="Cliente y trabajo">
              <p>
                <Link to={`/clientes/${d.cliente}`} className="font-medium text-acento">
                  {d.cliente_nombre}
                </Link>
              </p>
              <ul className="mt-2 space-y-1.5">
                {trabajos.map((t) => (
                  <li key={t.proyecto} className="flex items-baseline justify-between gap-3">
                    <Link to={`/proyectos/${t.proyecto}`} className="min-w-0 truncate text-acento">
                      {t.proyecto_referencia || t.proyecto_descripcion || `Trabajo ${t.proyecto}`}
                    </Link>
                    {trabajos.length > 1 && <span className="text-sm text-tinta-suave tabular-nums">{formatoPesos(t.valor)}</span>}
                  </li>
                ))}
              </ul>
            </Bloque>
            <Bloque titulo="Fechas">
              <Fila termino="Emitida" valor={formatoFecha(d.fecha_emision)} />
              <Fila termino="Plazo" valor={d.dias_pago === 1 ? '1 día' : `${d.dias_pago} días`} />
              <Fila termino="Vence" valor={formatoFecha(d.fecha_vencimiento)} fuerte={estado === 'VENCIDA'} />
            </Bloque>
          </div>

          <Bloque titulo="Valores e impuestos">
            <Fila termino="Subtotal (antes de IVA)" valor={formatoPesos(d.subtotal)} />
            <Fila termino="IVA" valor={formatoPesos(d.valor_iva)} />
            <Fila termino="Total" valor={formatoPesos(d.total)} fuerte separador />
            <Fila termino="Retención en la fuente esperada" valor={formatoPesos(d.rte_fte_esperada)} tenue />
            <Fila termino="Retención de ICA esperada" valor={formatoPesos(d.rte_ica_esperada)} tenue />
            <Fila termino="Dinero recibido" valor={formatoPesos(d.recibido)} separador />
            <Fila termino="Retenciones descontadas" valor={formatoPesos(d.retenido)} />
          </Bloque>

          <section aria-label="Pagos y abonos">
            <h3 className="mb-2 font-semibold">Pagos y abonos</h3>
            {movimientos.isPending ? (
              <CargandoBloque filas={2} />
            ) : !movimientos.data || movimientos.data.movimientos.length === 0 ? (
              <p className="rounded-lg border border-dashed border-borde-fuerte p-4 text-tinta-suave">
                Todavía no tiene pagos.
                {sePuedeCobrar && ' Usa «Registrar pago» cuando el cliente pague.'}
              </p>
            ) : (
              <ol className="divide-y divide-borde rounded-xl border border-borde">
                {movimientos.data.movimientos.map((m) => (
                  <li
                    key={`${m.id}-${m.fecha}`}
                    className={`flex flex-wrap items-start justify-between gap-2 p-3 ${m.activo ? '' : 'opacity-60'}`}
                  >
                    <span>
                      <strong>{formatoFecha(m.fecha)}</strong>
                      <span className="block text-sm text-tinta-suave">
                        {[m.cuenta, m.referencia].filter(Boolean).join(' · ') || 'Sin referencia'}
                        {aCentavos(m.retenciones) > 0n ? ` · retenciones ${formatoPesos(m.retenciones)}` : ''}
                      </span>
                      {!m.activo && <Insignia tono="neutro">Anulado</Insignia>}
                    </span>
                    <span className="text-right">
                      <span className={`block font-medium tabular-nums ${m.activo ? '' : 'line-through'}`}>{formatoPesos(m.valor)}</span>
                      {m.activo && (
                        <span className="block text-sm text-tinta-suave tabular-nums">quedó {formatoPesos(m.saldo_despues)}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {(d.cufe || d.notas) && (
            <section aria-label="Más datos" className="space-y-2 text-sm text-tinta-suave">
              {d.notas && <p className="whitespace-pre-line">{d.notas}</p>}
              {d.cufe && (
                <p className="break-all">
                  <span className="font-medium text-tinta">CUFE</span> {d.cufe}
                </p>
              )}
            </section>
          )}
        </div>
      )}
      <DialogoAnular
        abierto={anulando}
        documento={{ id: d.id, numero: d.numero, cliente: d.cliente }}
        onCancelar={() => setAnulando(false)}
        onListo={onAnulada}
        onError={(m) => {
          setError(m)
          setAnulando(false)
        }}
      />
    </PanelLateral>
  )
}

function Cifra({
  titulo,
  valor,
  detalle,
  destacada = false,
  tachado = false,
}: {
  titulo: string
  valor: string
  detalle?: string
  destacada?: boolean
  tachado?: boolean
}) {
  return (
    <div
      className={`rounded-xl border p-3 sm:p-4 ${
        destacada ? 'order-first col-span-2 border-tinta bg-tinta text-sobre-acento sm:order-none sm:col-span-1' : 'border-borde'
      }`}
    >
      <dt className={`text-sm ${destacada ? 'opacity-80' : 'text-tinta-suave'}`}>{titulo}</dt>
      <dd
        key={valor}
        className={`mt-1 text-xl font-semibold font-stretch-condensed sm:text-2xl tabular-nums motion-safe:animate-aparecer ${tachado ? 'line-through' : ''}`}
      >
        {formatoPesos(valor)}
      </dd>
      {detalle && <dd className={`text-sm ${destacada ? 'opacity-80' : 'text-tinta-suave'}`}>{detalle}</dd>}
    </div>
  )
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section aria-label={titulo} className="rounded-xl border border-borde p-4">
      <h3 className="mb-2 text-sm font-semibold text-tinta-suave">{titulo}</h3>
      <div>{children}</div>
    </section>
  )
}

function Fila({
  termino,
  valor,
  fuerte = false,
  tenue = false,
  separador = false,
}: {
  termino: string
  valor: string
  fuerte?: boolean
  tenue?: boolean
  separador?: boolean
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-1 ${separador ? 'mt-1 border-t border-borde pt-2' : ''} ${
        tenue ? 'text-tinta-suave' : ''
      }`}
    >
      <span>{termino}</span>
      <span className={`tabular-nums ${fuerte ? 'font-semibold' : ''}`}>{valor}</span>
    </div>
  )
}
