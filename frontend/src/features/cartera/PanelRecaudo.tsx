import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EntradaDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { Insignia } from '../../components/Insignia'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos, restarDecimales, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useCuentas } from '../catalogos/api'
import { hoyLocal } from '../costos/fechas'
import { SelectorCliente } from '../cotizaciones/SelectorCliente'
import { useEmpresa } from '../empresa/EmpresaContext'
import type { CuentaPorCobrar } from '../facturacion/types'
import { useCuentasPorCobrar, useRegistrarRecaudo } from './api'
import { ESTADOS, textoDias, type EstadoObligacion } from './types'

interface Props {
  /** Cliente ya elegido (desde el ranking o una factura). Si no, se elige en el panel. */
  cliente: { id: number; nombre: string } | null
  /** Documento que se marca de una vez (al tocar "Registrar pago" en una factura). */
  documento?: number
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

interface Linea {
  valor_aplicado: string
  retencion_fuente: string
  retencion_ica: string
  otras_deducciones: string
}

const NOMBRE_EMPRESA = { ZEO: 'ZËO', JB: 'JB' } as const

function lineaSugerida(d: CuentaPorCobrar): Linea {
  const s = d.sugerencia
  return {
    valor_aplicado: s?.valor_aplicado ?? d.saldo,
    retencion_fuente: s?.retencion_fuente ?? '0',
    retencion_ica: s?.retencion_ica ?? '0',
    otras_deducciones: '0',
  }
}

const cubre = (l: Linea) => sumarDecimales([l.valor_aplicado, l.retencion_fuente, l.retencion_ica, l.otras_deducciones])

/**
 * Registrar un pago de un cliente (E6-1): se marcan las facturas que paga y el sistema propone el dinero y las
 * retenciones que el cliente suele descontar (RF-61). El valor recibido lo suma el sistema (RF-04).
 */
export function PanelRecaudo({ cliente: inicial, documento, onCerrar, onListo }: Props) {
  const { empresa } = useEmpresa()
  const [cliente, setCliente] = useState(inicial)
  const { data, isPending } = useCuentasPorCobrar(
    { cliente: cliente?.id ?? '', con_saldo: 'true', empresa, page_size: 200 },
    cliente !== null,
  )
  const { data: cuentas } = useCuentas()
  const registrar = useRegistrarRecaudo()
  const [lineas, setLineas] = useState<Record<number, Linea>>({})
  const [precargado, setPrecargado] = useState(false)
  const [fecha, setFecha] = useState(hoyLocal)
  const [cuenta, setCuenta] = useState('')
  const [referencia, setReferencia] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Lo más antiguo primero: así se abona primero lo que venció antes.
  const documentos = [...(data?.results ?? [])].sort(
    (a, b) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento) || a.id - b.id,
  )
  if (!precargado && documento && documentos.length > 0) {
    const d = documentos.find((x) => x.id === documento)
    setPrecargado(true)
    if (d) setLineas({ [d.id]: lineaSugerida(d) })
  }
  const elegidos = documentos.filter((d) => d.id in lineas)
  const empresaPago = elegidos[0]?.empresa_codigo
  const dinero = sumarDecimales(elegidos.map((d) => lineas[d.id].valor_aplicado))
  const retenciones = restarDecimales(sumarDecimales(elegidos.map((d) => cubre(lineas[d.id]))), dinero)
  const pasados = elegidos.filter((d) => aCentavos(cubre(lineas[d.id])) > aCentavos(d.saldo))
  const vacios = elegidos.filter((d) => aCentavos(cubre(lineas[d.id])) === 0n)
  const debe = sumarDecimales(documentos.map((d) => d.saldo))

  function marcar(d: CuentaPorCobrar, si: boolean) {
    setLineas((v) => {
      const nuevo = { ...v }
      if (si) nuevo[d.id] = lineaSugerida(d)
      else delete nuevo[d.id]
      return nuevo
    })
  }

  function cambiar(id: number, campo: keyof Linea, valor: string) {
    setLineas((v) => ({ ...v, [id]: { ...v[id], [campo]: valor || '0' } }))
  }

  async function enviar() {
    if (!cliente) return
    setError(null)
    try {
      await registrar.mutateAsync({
        cliente: cliente.id,
        fecha,
        cuenta: Number(cuenta),
        referencia,
        notas: '',
        aplicaciones: elegidos.map((d) => ({ documento: d.id, ...lineas[d.id] })),
      })
      const queda = restarDecimales(
        sumarDecimales(documentos.filter((d) => d.empresa_codigo === empresaPago).map((d) => d.saldo)),
        sumarDecimales(elegidos.map((d) => cubre(lineas[d.id]))),
      )
      onListo(
        `Listo: se registró el pago de ${formatoPesos(dinero)} de ${cliente.nombre}. ` +
          (aCentavos(queda) > 0n ? `Todavía le debe ${formatoPesos(queda)}.` : 'Quedó al día.'),
      )
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={cliente ? `Pago de ${cliente.nombre}` : 'Registrar un pago de un cliente'}
      subtitulo="Marque las facturas que paga. El sistema propone el dinero y las retenciones; puede cambiarlos."
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        {!inicial && (
          <SelectorCliente
            valor={cliente?.id ?? null}
            etiquetaValor={cliente?.nombre}
            onCambio={(id, nombre) => {
              setLineas({})
              setCliente(id === null ? null : { id, nombre })
            }}
          />
        )}
        {!cliente ? null : isPending ? (
          <p className="text-tinta-suave">Cargando las facturas pendientes…</p>
        ) : documentos.length === 0 ? (
          <Aviso tono="exito">{cliente.nombre} no tiene facturas pendientes de pago.</Aviso>
        ) : (
          <>
            <p>
              {cliente.nombre} debe <strong>{formatoPesos(debe)}</strong> en{' '}
              {documentos.length === 1 ? '1 factura' : `${documentos.length} facturas`}.
            </p>
            <ul className="space-y-3">
              {documentos.map((d) => {
                const marcado = d.id in lineas
                const otraEmpresa = empresaPago !== undefined && d.empresa_codigo !== empresaPago
                const estado = ESTADOS[d.estado_pago as EstadoObligacion] ?? ESTADOS.AL_DIA
                const l = lineas[d.id]
                const pasa = marcado && aCentavos(cubre(l)) > aCentavos(d.saldo)
                return (
                  <li key={d.id} className={`rounded-xl border p-3 ${marcado ? 'border-acento' : 'border-borde'}`}>
                    <label className={`flex items-start gap-3 ${otraEmpresa ? 'opacity-60' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        className="mt-1 size-5 accent-acento"
                        checked={marcado}
                        disabled={otraEmpresa}
                        onChange={(e) => marcar(d, e.target.checked)}
                      />
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <strong>
                            {d.numero} · {d.proyecto_referencia || d.proyecto_descripcion}
                          </strong>
                          <Insignia tono={estado.tono}>{textoDias(d.dias, d.estado_pago as EstadoObligacion)}</Insignia>
                        </span>
                        <span className="block text-sm text-tinta-suave">
                          Emitida el {formatoFecha(d.fecha_emision)} · {NOMBRE_EMPRESA[d.empresa_codigo]} · total{' '}
                          {formatoPesos(d.total)}
                        </span>
                        <span className="block text-sm">
                          Le quedan {formatoPesos(d.saldo)} por pagar
                          {aCentavos(d.recibido) > 0n ? ` (ya abonó ${formatoPesos(d.recibido)})` : ''}
                        </span>
                        {otraEmpresa && (
                          <span className="block text-sm text-tinta-suave">
                            Es de {NOMBRE_EMPRESA[d.empresa_codigo]}: regístrelo en otro pago.
                          </span>
                        )}
                      </span>
                    </label>
                    {marcado && (
                      <div className="mt-3 grid gap-3 pl-8 sm:grid-cols-2">
                        <Monto etiqueta="Dinero que entró" valor={l.valor_aplicado} onCambio={(v) => cambiar(d.id, 'valor_aplicado', v)} />
                        <Monto etiqueta="Retención en la fuente" valor={l.retencion_fuente} onCambio={(v) => cambiar(d.id, 'retencion_fuente', v)} />
                        <Monto etiqueta="Retención de ICA" valor={l.retencion_ica} onCambio={(v) => cambiar(d.id, 'retencion_ica', v)} />
                        <Monto etiqueta="Otros descuentos" valor={l.otras_deducciones} onCambio={(v) => cambiar(d.id, 'otras_deducciones', v)} />
                        {pasa && (
                          <p className="text-sm text-peligro sm:col-span-2">
                            Suma {formatoPesos(cubre(l))} y solo le quedan {formatoPesos(d.saldo)} por pagar.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>

            <div className="space-y-4 border-t border-borde pt-4">
              <CampoFecha etiqueta="Fecha en que entró el dinero" obligatorio valor={fecha} onCambio={setFecha} />
              <CampoSelect
                etiqueta="¿A qué cuenta entró?"
                obligatorio
                opcionVacia="Elija la cuenta"
                opciones={(cuentas ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
                value={cuenta}
                onChange={(e) => setCuenta(e.target.value)}
              />
              <CampoTexto
                etiqueta="Referencia"
                placeholder="Ej.: número de la transferencia"
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            </div>

            {elegidos.length > 0 && (
              <p className="rounded-lg bg-fondo p-3" aria-live="polite">
                Entran <strong>{formatoPesos(dinero)}</strong> a {empresaPago ? NOMBRE_EMPRESA[empresaPago] : ''} por{' '}
                {elegidos.length === 1 ? '1 factura' : `${elegidos.length} facturas`}
                {aCentavos(retenciones) > 0n ? `; el cliente retuvo ${formatoPesos(retenciones)}` : ''}.
                {vacios.length > 0 && ' Falta el valor de alguna.'}
              </p>
            )}
            <Boton
              onClick={() => void enviar()}
              disabled={
                elegidos.length === 0 || pasados.length > 0 || vacios.length > 0 || !fecha || !cuenta || aCentavos(dinero) === 0n
              }
              cargando={registrar.isPending}
            >
              Registrar el pago
            </Boton>
          </>
        )}
      </div>
    </PanelLateral>
  )
}

function Monto({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-tinta-suave">{etiqueta}</span>
      <EntradaDinero aria-label={etiqueta} valor={valor} onCambio={onCambio} />
    </label>
  )
}
