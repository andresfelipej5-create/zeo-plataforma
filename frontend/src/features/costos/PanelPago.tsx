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
import { useEmpresa } from '../empresa/EmpresaContext'
import { textoMes } from '../proyectos/types'
import { useCostos, useRegistrarPago } from './api'
import { hoyLocal } from './fechas'
import { ESTADOS_PAGO, nombreCosto, nombreTrabajo, type Costo } from './types'

interface Props {
  proveedor: { id: number; nombre: string }
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

const NOMBRE_EMPRESA = { ZEO: 'ZËO', JB: 'JB' } as const

interface Retencion {
  fuente: string
  ica: string
}
const SIN_RETENCION: Retencion = { fuente: '0', ica: '0' }
const retenidoDe = (r?: Retencion) => (r ? sumarDecimales([r.fuente, r.ica]) : '0')

function Monto({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-tinta-suave">{etiqueta}</span>
      <EntradaDinero aria-label={etiqueta} valor={valor} onCambio={onCambio} />
    </label>
  )
}

/**
 * Pagarle a un proveedor: se marcan los costos que cubre el pago (todos, los de un mes o algunos) y, si es un abono,
 * se cambia el valor. El total lo suma el sistema (RF-04). Un pago sale de una sola empresa.
 */
export function PanelPago({ proveedor, onCerrar, onListo }: Props) {
  const { empresa } = useEmpresa()
  const { data, isPending } = useCostos({
    proveedor: proveedor.id,
    con_saldo: 'true',
    activo: 'true',
    empresa,
    page_size: 500,
  })
  const { data: cuentas } = useCuentas()
  const registrar = useRegistrarPago()
  const [valores, setValores] = useState<Record<number, string>>({})
  // Retenciones que se le practican al proveedor en este pago (B-4): bajan lo que se le debe, no son dinero que sale.
  const [retenciones, setRetenciones] = useState<Record<number, Retencion>>({})
  const [fecha, setFecha] = useState(hoyLocal)
  const [cuenta, setCuenta] = useState('')
  const [referencia, setReferencia] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Lo pendiente, del más antiguo al más reciente (así se paga primero lo que vence antes).
  const costos = [...(data?.results ?? [])].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id)
  const elegidos = costos.filter((c) => c.id in valores)
  const empresaPago = elegidos[0]?.empresa_codigo
  const total = sumarDecimales(elegidos.map((c) => valores[c.id]))
  const retenido = sumarDecimales(elegidos.map((c) => retenidoDe(retenciones[c.id])))
  const cubre = (c: Costo) => sumarDecimales([valores[c.id], retenidoDe(retenciones[c.id])])
  const pasados = elegidos.filter((c) => aCentavos(cubre(c)) > aCentavos(c.saldo))
  const vacios = elegidos.filter((c) => aCentavos(cubre(c)) === 0n)
  const debe = sumarDecimales(costos.map((c) => c.saldo))
  const queda = restarDecimales(
    sumarDecimales(costos.filter((c) => c.empresa_codigo === empresaPago).map((c) => c.saldo)),
    sumarDecimales([total, retenido]),
  )

  /** Cambia una retención; si el dinero cubría el resto del saldo, se ajusta solo (saldo − retenciones). */
  function cambiarRetencion(c: Costo, campo: keyof Retencion, valor: string) {
    const antes = retenciones[c.id] ?? SIN_RETENCION
    const despues = { ...antes, [campo]: valor || '0' }
    setRetenciones((r) => ({ ...r, [c.id]: despues }))
    if (aCentavos(valores[c.id]) === aCentavos(restarDecimales(c.saldo, retenidoDe(antes)))) {
      const resto = restarDecimales(c.saldo, retenidoDe(despues))
      setValores((v) => ({ ...v, [c.id]: aCentavos(resto) > 0n ? resto : '0' }))
    }
  }
  const meses = [...new Set(costos.map((c) => c.fecha.slice(0, 7)))]

  function marcar(c: Costo, si: boolean) {
    setValores((v) => {
      const nuevo = { ...v }
      if (si) nuevo[c.id] = c.saldo
      else delete nuevo[c.id]
      return nuevo
    })
    if (!si)
      setRetenciones((r) => {
        const nuevo = { ...r }
        delete nuevo[c.id]
        return nuevo
      })
  }

  /** Marca todos los de una empresa (o de un mes de esa empresa). */
  function marcarVarios(filtro: (c: Costo) => boolean) {
    const base = empresaPago ?? costos.find(filtro)?.empresa_codigo
    setValores(Object.fromEntries(costos.filter((c) => filtro(c) && c.empresa_codigo === base).map((c) => [c.id, c.saldo])))
  }

  async function enviar() {
    setError(null)
    try {
      await registrar.mutateAsync({
        proveedor: proveedor.id,
        fecha,
        cuenta: cuenta ? Number(cuenta) : null,
        referencia,
        notas: '',
        aplicaciones: elegidos.map((c) => ({
          costo: c.id,
          valor: valores[c.id],
          ...(retenciones[c.id] ? { retencion_fuente: retenciones[c.id].fuente, retencion_ica: retenciones[c.id].ica } : {}),
        })),
      })
      onListo(
        `Listo: se registró el pago de ${formatoPesos(total)} a ${proveedor.nombre}` +
          (aCentavos(retenido) > 0n ? ` (con ${formatoPesos(retenido)} de retenciones). ` : '. ') +
          (aCentavos(queda) > 0n ? `Todavía le debes ${formatoPesos(queda)}.` : 'Quedó al día con este proveedor.'),
      )
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={`Pagarle a ${proveedor.nombre}`}
      subtitulo="Marca lo que cubre este pago. Si es un abono, cambia el valor."
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        {isPending ? (
          <p className="text-tinta-suave">Cargando lo que se le debe…</p>
        ) : costos.length === 0 ? (
          <Aviso tono="exito">No se le debe nada a {proveedor.nombre}.</Aviso>
        ) : (
          <>
            <p>
              Se le deben <strong>{formatoPesos(debe)}</strong> en{' '}
              {costos.length === 1 ? '1 costo' : `${costos.length} costos`}.
            </p>
            <div className="flex flex-wrap gap-2" aria-label="Marcar rápido">
              <Boton variante="secundario" onClick={() => marcarVarios(() => true)}>
                Marcar todo
              </Boton>
              {meses.length > 1 &&
                meses.map((m) => (
                  <Boton key={m} variante="secundario" onClick={() => marcarVarios((c) => c.fecha.startsWith(m))}>
                    Solo {textoMes(Number(m.slice(0, 4)), Number(m.slice(5, 7))).toLowerCase()}
                  </Boton>
                ))}
              {elegidos.length > 0 && (
                <Boton
                  variante="enlace"
                  onClick={() => {
                    setValores({})
                    setRetenciones({})
                  }}
                >
                  Desmarcar
                </Boton>
              )}
            </div>
            <ul className="space-y-3">
              {costos.map((c) => {
                const marcado = c.id in valores
                const otraEmpresa = empresaPago !== undefined && c.empresa_codigo !== empresaPago
                const estado = ESTADOS_PAGO[c.estado_pago]
                const parcial = aCentavos(c.pagado) > 0n
                return (
                  <li key={c.id} className={`rounded-xl border p-3 ${marcado ? 'border-acento' : 'border-borde'}`}>
                    <label className={`flex items-start gap-3 ${otraEmpresa ? 'opacity-60' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        className="mt-1 size-5 accent-acento"
                        checked={marcado}
                        disabled={otraEmpresa}
                        onChange={(e) => marcar(c, e.target.checked)}
                      />
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <strong>{nombreTrabajo(c) || 'Sin proyecto'}</strong>
                          <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                        </span>
                        <span className="block text-sm text-tinta-suave">
                          {nombreCosto(c)} · {formatoFecha(c.fecha)} · {NOMBRE_EMPRESA[c.empresa_codigo]}
                          {c.numero_documento ? ` · N.º ${c.numero_documento}` : ''}
                        </span>
                        <span className="block text-sm">
                          Debe {formatoPesos(c.saldo)}
                          {parcial ? ` (de ${formatoPesos(c.valor)}; ya abonó ${formatoPesos(c.pagado)})` : ''}
                        </span>
                        {otraEmpresa && (
                          <span className="block text-sm text-tinta-suave">
                            Es de {NOMBRE_EMPRESA[c.empresa_codigo]}: págalo en otro pago.
                          </span>
                        )}
                      </span>
                    </label>
                    {marcado && (
                      <div className="mt-2 space-y-2 pl-8">
                        <EntradaDinero
                          aria-label={`Valor a pagar de ${nombreCosto(c)}`}
                          valor={valores[c.id]}
                          onCambio={(v) => setValores((vs) => ({ ...vs, [c.id]: v }))}
                          error={aCentavos(cubre(c)) > aCentavos(c.saldo) ? 'pasa' : null}
                        />
                        {retenciones[c.id] ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            <Monto
                              etiqueta="Retención en la fuente"
                              valor={retenciones[c.id].fuente}
                              onCambio={(v) => cambiarRetencion(c, 'fuente', v)}
                            />
                            <Monto etiqueta="Retención de ICA" valor={retenciones[c.id].ica} onCambio={(v) => cambiarRetencion(c, 'ica', v)} />
                          </div>
                        ) : (
                          <Boton variante="enlace" onClick={() => setRetenciones((r) => ({ ...r, [c.id]: SIN_RETENCION }))}>
                            Le retuve algo
                          </Boton>
                        )}
                        {aCentavos(cubre(c)) > aCentavos(c.saldo) && (
                          <p className="text-sm text-peligro">
                            Solo le quedan {formatoPesos(c.saldo)} por pagar a este costo
                            {retenciones[c.id] ? ' (el pago más las retenciones lo pasan)' : ''}.
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>

            <div className="space-y-4 border-t border-borde pt-4">
              <CampoFecha etiqueta="Fecha del pago" obligatorio valor={fecha} onCambio={setFecha} />
              <CampoSelect
                etiqueta="¿De qué cuenta salió?"
                opcionVacia="No sé / otra"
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
                Se registrará un pago de <strong>{formatoPesos(total)}</strong> a {proveedor.nombre} desde{' '}
                {empresaPago ? NOMBRE_EMPRESA[empresaPago] : ''}, que cubre{' '}
                {elegidos.length === 1 ? '1 costo' : `${elegidos.length} costos`}
                {aCentavos(retenido) > 0n ? ` y le retienes ${formatoPesos(retenido)}` : ''}.{' '}
                {pasados.length === 0 && vacios.length === 0 && aCentavos(queda) > 0n
                  ? `Después le quedarás debiendo ${formatoPesos(queda)}.`
                  : ''}
                {pasados.length === 0 && vacios.length === 0 && aCentavos(queda) === 0n
                  ? 'Con esto queda al día.'
                  : ''}
                {vacios.length > 0 && 'Falta el valor de alguno.'}
              </p>
            )}
            <Boton
              onClick={() => void enviar()}
              disabled={elegidos.length === 0 || pasados.length > 0 || vacios.length > 0 || !fecha}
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
