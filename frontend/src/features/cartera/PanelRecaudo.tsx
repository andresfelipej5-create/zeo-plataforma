import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Ayuda } from '../../components/Ayuda'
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
import { MEDIOS_RECAUDO, type CuentaPorCobrar, type MedioRecaudo, type TrabajoSinDocumento } from '../facturacion/types'
import { textoMes } from '../proyectos/types'
import { useCuentasPorCobrar, useRegistrarRecaudo, useTrabajosSinDocumento } from './api'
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
const contar = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`)

/**
 * Registrar un pago de un cliente (E6-1): se marcan las facturas que paga y el sistema propone el dinero y las
 * retenciones que el cliente suele descontar (RF-61). El valor recibido lo suma el sistema (RF-04).
 * El pago puede entrar al banco, en efectivo o como canje, y puede cubrir trabajos que no tienen factura (B-3, T-48).
 */
export function PanelRecaudo({ cliente: inicial, documento, onCerrar, onListo }: Props) {
  const { empresa } = useEmpresa()
  const [cliente, setCliente] = useState(inicial)
  const { data, isPending } = useCuentasPorCobrar(
    { cliente: cliente?.id ?? '', con_saldo: 'true', empresa, page_size: 200 },
    cliente !== null,
  )
  const sinDocumento = useTrabajosSinDocumento(cliente?.id ?? null, empresa)
  const { data: cuentas } = useCuentas()
  const registrar = useRegistrarRecaudo()
  const [lineas, setLineas] = useState<Record<number, Linea>>({})
  const [cobrosTrabajo, setCobrosTrabajo] = useState<Record<number, string>>({})
  const [verSinFactura, setVerSinFactura] = useState(false)
  const [precargado, setPrecargado] = useState(false)
  const [fecha, setFecha] = useState(hoyLocal)
  const [medio, setMedio] = useState<MedioRecaudo>('BANCO')
  const [cuenta, setCuenta] = useState('')
  const [referencia, setReferencia] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Lo más antiguo primero: así se abona primero lo que venció antes.
  const documentos = [...(data?.results ?? [])].sort(
    (a, b) => a.fecha_vencimiento.localeCompare(b.fecha_vencimiento) || a.id - b.id,
  )
  const trabajos = sinDocumento.data ?? []
  if (!precargado && documento && documentos.length > 0) {
    const d = documentos.find((x) => x.id === documento)
    setPrecargado(true)
    if (d) setLineas({ [d.id]: lineaSugerida(d) })
  }
  const elegidos = documentos.filter((d) => d.id in lineas)
  const trabajosElegidos = trabajos.filter((t) => t.id in cobrosTrabajo)
  const empresaPago = elegidos[0]?.empresa_codigo ?? trabajosElegidos[0]?.empresa_codigo
  const dinero = sumarDecimales([
    ...elegidos.map((d) => lineas[d.id].valor_aplicado),
    ...trabajosElegidos.map((t) => cobrosTrabajo[t.id]),
  ])
  const retenciones = restarDecimales(sumarDecimales(elegidos.map((d) => cubre(lineas[d.id]))), sumarDecimales(elegidos.map((d) => lineas[d.id].valor_aplicado)))
  const pasados =
    elegidos.some((d) => aCentavos(cubre(lineas[d.id])) > aCentavos(d.saldo)) ||
    trabajosElegidos.some((t) => aCentavos(cobrosTrabajo[t.id]) > aCentavos(t.saldo))
  const vacios =
    elegidos.some((d) => aCentavos(cubre(lineas[d.id])) === 0n) ||
    trabajosElegidos.some((t) => aCentavos(cobrosTrabajo[t.id]) === 0n)
  const debe = sumarDecimales(documentos.map((d) => d.saldo))
  const cuantos = elegidos.length + trabajosElegidos.length
  const cargando = isPending || sinDocumento.isPending
  const mostrarTrabajos = trabajos.length > 0 && (documentos.length === 0 || verSinFactura || trabajosElegidos.length > 0)

  function marcar(d: CuentaPorCobrar, si: boolean) {
    setLineas((v) => {
      const nuevo = { ...v }
      if (si) nuevo[d.id] = lineaSugerida(d)
      else delete nuevo[d.id]
      return nuevo
    })
  }

  function marcarTrabajo(t: TrabajoSinDocumento, si: boolean) {
    setCobrosTrabajo((v) => {
      const nuevo = { ...v }
      if (si) nuevo[t.id] = t.saldo
      else delete nuevo[t.id]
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
        medio,
        cuenta: medio === 'BANCO' ? Number(cuenta) : null,
        referencia,
        notas: '',
        aplicaciones: [
          ...elegidos.map((d) => ({ documento: d.id, ...lineas[d.id] })),
          ...trabajosElegidos.map((t) => ({ proyecto: t.id, valor_aplicado: cobrosTrabajo[t.id] })),
        ],
      })
      const queda = restarDecimales(
        sumarDecimales([
          ...documentos.filter((d) => d.empresa_codigo === empresaPago).map((d) => d.saldo),
          ...trabajosElegidos.map((t) => t.saldo),
        ]),
        sumarDecimales([...elegidos.map((d) => cubre(lineas[d.id])), ...trabajosElegidos.map((t) => cobrosTrabajo[t.id])]),
      )
      const como = medio === 'CANJE' ? 'el canje' : 'el pago'
      onListo(
        `Listo: se registró ${como} de ${formatoPesos(dinero)} de ${cliente.nombre}. ` +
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
      subtitulo="Marque lo que paga. El sistema propone el dinero y las retenciones; puede cambiarlos."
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
              setCobrosTrabajo({})
              setCliente(id === null ? null : { id, nombre })
            }}
          />
        )}
        {!cliente ? null : cargando ? (
          <p className="text-tinta-suave">Cargando lo pendiente…</p>
        ) : documentos.length === 0 && trabajos.length === 0 ? (
          <Aviso tono="exito">{cliente.nombre} no tiene nada pendiente de pago.</Aviso>
        ) : (
          <>
            {documentos.length > 0 && (
              <>
                <p>
                  {cliente.nombre} debe <strong>{formatoPesos(debe)}</strong> en {contar(documentos.length, 'factura', 'facturas')}.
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
                            <Monto etiqueta={medio === 'CANJE' ? 'Valor del canje' : 'Dinero que entró'} valor={l.valor_aplicado} onCambio={(v) => cambiar(d.id, 'valor_aplicado', v)} />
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
              </>
            )}

            {trabajos.length > 0 && !mostrarTrabajos && (
              <Boton variante="enlace" onClick={() => setVerSinFactura(true)}>
                Cobrar un trabajo sin factura ({trabajos.length})
              </Boton>
            )}
            {mostrarTrabajos && (
              <section aria-label="Trabajos sin factura" className="space-y-3">
                <div className="flex items-center gap-1">
                  <h3 className="font-semibold">Trabajos sin factura</h3>
                  <Ayuda sobre="Trabajos sin factura">
                    Para trabajos cobrados en efectivo o por canje, sin factura ni cuenta de cobro. No llevan
                    retenciones.
                  </Ayuda>
                </div>
                <ul className="space-y-3">
                  {trabajos.map((t) => {
                    const marcado = t.id in cobrosTrabajo
                    const otraEmpresa = empresaPago !== undefined && t.empresa_codigo !== empresaPago
                    const pasa = marcado && aCentavos(cobrosTrabajo[t.id]) > aCentavos(t.saldo)
                    const nombre = t.referencia || t.descripcion || `Trabajo ${t.id}`
                    return (
                      <li key={t.id} className={`rounded-xl border p-3 ${marcado ? 'border-acento' : 'border-borde'}`}>
                        <label className={`flex items-start gap-3 ${otraEmpresa ? 'opacity-60' : 'cursor-pointer'}`}>
                          <input
                            type="checkbox"
                            className="mt-1 size-5 accent-acento"
                            checked={marcado}
                            disabled={otraEmpresa}
                            onChange={(e) => marcarTrabajo(t, e.target.checked)}
                            aria-label={`Cobrar ${nombre}`}
                          />
                          <span className="flex-1">
                            <strong className="block">{nombre}</strong>
                            <span className="block text-sm text-tinta-suave">
                              {textoMes(t.anio, t.mes)} · {NOMBRE_EMPRESA[t.empresa_codigo]} · valor {formatoPesos(t.valor_neto)}
                            </span>
                            <span className="block text-sm">
                              Le quedan {formatoPesos(t.saldo)} por cobrar
                              {aCentavos(t.cobrado) > 0n ? ` (ya pagó ${formatoPesos(t.cobrado)})` : ''}
                            </span>
                          </span>
                        </label>
                        {marcado && (
                          <div className="mt-3 pl-8 sm:max-w-xs">
                            <Monto
                              etiqueta={medio === 'CANJE' ? 'Valor del canje' : 'Dinero que entró'}
                              valor={cobrosTrabajo[t.id]}
                              onCambio={(v) => setCobrosTrabajo((x) => ({ ...x, [t.id]: v || '0' }))}
                            />
                            {pasa && <p className="mt-2 text-sm text-peligro">Solo le quedan {formatoPesos(t.saldo)} por cobrar.</p>}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <div className="space-y-4 border-t border-borde pt-4">
              <CampoFecha etiqueta={medio === 'CANJE' ? 'Fecha del canje' : 'Fecha en que entró el dinero'} obligatorio valor={fecha} onCambio={setFecha} />
              <CampoSelect
                etiqueta="¿Cómo pagó?"
                opciones={MEDIOS_RECAUDO}
                value={medio}
                onChange={(e) => setMedio(e.target.value as MedioRecaudo)}
                nota={medio === 'CANJE' ? 'Un canje salda lo que debe, pero no cuenta como dinero que entró.' : undefined}
              />
              {medio === 'BANCO' && (
                <CampoSelect
                  etiqueta="¿A qué cuenta entró?"
                  obligatorio
                  opcionVacia="Elija la cuenta"
                  opciones={(cuentas ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
                  value={cuenta}
                  onChange={(e) => setCuenta(e.target.value)}
                />
              )}
              <CampoTexto
                etiqueta={medio === 'CANJE' ? 'Qué se recibió' : 'Referencia'}
                placeholder={
                  medio === 'BANCO' ? 'Ej.: número de la transferencia' : medio === 'CANJE' ? 'Ej.: productos para la sesión' : 'Ej.: recibo 015'
                }
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
              />
            </div>

            {cuantos > 0 && (
              <p className="rounded-lg bg-fondo p-3" aria-live="polite">
                {medio === 'CANJE' ? 'Se saldan' : 'Entran'} <strong>{formatoPesos(dinero)}</strong>
                {medio === 'EFECTIVO' ? ' en efectivo' : ''} a {empresaPago ? NOMBRE_EMPRESA[empresaPago] : ''} por{' '}
                {[
                  elegidos.length > 0 ? contar(elegidos.length, 'factura', 'facturas') : '',
                  trabajosElegidos.length > 0 ? contar(trabajosElegidos.length, 'trabajo sin factura', 'trabajos sin factura') : '',
                ]
                  .filter(Boolean)
                  .join(' y ')}
                {aCentavos(retenciones) > 0n ? `; el cliente retuvo ${formatoPesos(retenciones)}` : ''}.
                {vacios && ' Falta el valor de alguno.'}
              </p>
            )}
            <Boton
              onClick={() => void enviar()}
              disabled={cuantos === 0 || pasados || vacios || !fecha || (medio === 'BANCO' && !cuenta) || aCentavos(dinero) === 0n}
              cargando={registrar.isPending}
            >
              {medio === 'CANJE' ? 'Registrar el canje' : 'Registrar el pago'}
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
