import { useRef, useState, type FormEvent } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EntradaDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { Icono } from '../../components/Icono'
import { aCentavos, restarDecimales, sumarDecimales } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import { useRegistrarRecaudo } from '../cartera/api'
import { useCuentas } from '../catalogos/api'
import { hoyLocal } from '../costos/fechas'
import { MEDIOS_RECAUDO, type CuentaPorCobrar, type MedioRecaudo } from './types'

/** Última cuenta usada al registrar un pago: la próxima vez queda elegida sola. */
export const CLAVE_CUENTA_RECAUDO = 'zeo.cuenta-recaudo'

const MEDIOS_CORTOS: Record<MedioRecaudo, { titulo: string; detalle: string }> = {
  BANCO: { titulo: 'Transferencia', detalle: 'o consignación' },
  EFECTIVO: { titulo: 'Efectivo', detalle: 'en la mano' },
  CANJE: { titulo: 'Canje', detalle: 'no es dinero' },
}

interface Errores {
  valor?: string
  fecha?: string
  cuenta?: string
}

interface Props {
  factura: CuentaPorCobrar
  onCancelar: () => void
  /** Se guardó: mensaje para mostrar en el detalle. */
  onPagado: (mensaje: string) => void
  /** El cliente pagó varias facturas juntas: abrir el registro de pagos completo. */
  onVarias?: () => void
}

/**
 * Registrar el pago de una factura (T-64): todo en un solo formulario amplio. Llega lleno con lo sugerido (lo que
 * falta, menos las retenciones que el cliente suele descontar, RF-61), la fecha de hoy y la última cuenta usada.
 * Usa la misma API de siempre (`/recaudos/`), con esta factura como única aplicación.
 */
export function PagoFactura({ factura: d, onCancelar, onPagado, onVarias }: Props) {
  const registrar = useRegistrarRecaudo()
  const { data: cuentas } = useCuentas()
  const sugerido = {
    valor: d.sugerencia?.valor_aplicado ?? d.saldo,
    fuente: d.sugerencia?.retencion_fuente ?? '0',
    ica: d.sugerencia?.retencion_ica ?? '0',
  }
  const [valor, setValor] = useState(sugerido.valor)
  const [fuente, setFuente] = useState(sugerido.fuente)
  const [ica, setIca] = useState(sugerido.ica)
  const [otras, setOtras] = useState('0')
  const [verRetenciones, setVerRetenciones] = useState(aCentavos(sumarDecimales([sugerido.fuente, sugerido.ica])) > 0n)
  const [fecha, setFecha] = useState(hoyLocal)
  const [medio, setMedio] = useState<MedioRecaudo>('BANCO')
  const [cuenta, setCuenta] = useState('')
  const [cuentaPuesta, setCuentaPuesta] = useState(false)
  const [referencia, setReferencia] = useState('')
  const [intentado, setIntentado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const formulario = useRef<HTMLFormElement>(null)

  // La cuenta queda elegida sola: la única que hay, o la última que se usó.
  if (!cuentaPuesta && cuentas) {
    setCuentaPuesta(true)
    const ultima = localStorage.getItem(CLAVE_CUENTA_RECAUDO)
    const elegida = cuentas.length === 1 ? cuentas[0] : cuentas.find((c) => String(c.id) === ultima)
    if (elegida) setCuenta(String(elegida.id))
  }

  const retenciones = sumarDecimales([fuente, ica, otras])
  const cubre = sumarDecimales([valor, retenciones])
  const queda = restarDecimales(d.saldo, cubre)
  // `aCentavos` no lee negativos: se compara lo cubierto contra el saldo.
  const pasa = aCentavos(cubre) > aCentavos(d.saldo)
  const esCanje = medio === 'CANJE'

  function validar(): Errores {
    const e: Errores = {}
    if (aCentavos(valor) <= 0n) e.valor = esCanje ? 'Escriba el valor del canje.' : 'Escriba cuánto dinero entró.'
    else if (pasa) e.valor = `Suma ${formatoPesos(cubre)} y solo faltan ${formatoPesos(d.saldo)} por cobrar.`
    if (!fecha) e.fecha = 'Elija la fecha.'
    if (medio === 'BANCO' && !cuenta) e.cuenta = 'Elija a qué cuenta entró.'
    return e
  }
  const errores = intentado ? validar() : {}

  function usarSugerido() {
    setValor(sugerido.valor)
    setFuente(sugerido.fuente)
    setIca(sugerido.ica)
    setOtras('0')
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntentado(true)
    setError(null)
    const faltan = validar()
    if (Object.keys(faltan).length > 0) {
      // Lleva el foco al primer campo con error.
      formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    try {
      await registrar.mutateAsync({
        cliente: d.cliente,
        fecha,
        medio,
        cuenta: medio === 'BANCO' ? Number(cuenta) : null,
        referencia: referencia.trim(),
        notas: '',
        aplicaciones: [
          { documento: d.id, valor_aplicado: valor, retencion_fuente: fuente, retencion_ica: ica, otras_deducciones: otras },
        ],
      })
      if (medio === 'BANCO') localStorage.setItem(CLAVE_CUENTA_RECAUDO, cuenta)
      const retuvo = aCentavos(retenciones) > 0n ? ` y el cliente retuvo ${formatoPesos(retenciones)}` : ''
      const inicio = esCanje
        ? `Canje registrado por ${formatoPesos(valor)}${retuvo}.`
        : `Pago registrado: entraron ${formatoPesos(valor)}${retuvo}.`
      onPagado(
        `${inicio} ${aCentavos(queda) > 0n ? `Faltan ${formatoPesos(queda)} por cobrar.` : `${d.numero} quedó pagada.`}`,
      )
    } catch (err) {
      setError(erroresDeApi(err).general)
    }
  }

  return (
    <form ref={formulario} onSubmit={(e) => void enviar(e)} noValidate className="space-y-6">
      {error && <Aviso tono="peligro">{error}</Aviso>}

      <section aria-label="Cuánto pagó" className="rounded-xl border border-borde p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor="valor-pago" className="text-lg font-semibold">
            {esCanje ? '¿Por cuánto fue el canje?' : '¿Cuánto dinero entró?'}
          </label>
          <span className="text-sm text-tinta-suave">
            Falta por cobrar <strong className="text-tinta tabular-nums">{formatoPesos(d.saldo)}</strong>
          </span>
        </div>
        <div className="mt-3">
          <EntradaDinero
            id="valor-pago"
            valor={valor}
            onCambio={(v) => setValor(v || '0')}
            error={errores.valor}
            aria-describedby="valor-pago-nota"
            className="[&_input]:h-14 [&_input]:text-2xl [&_input]:font-semibold [&_input]:tabular-nums"
          />
        </div>
        <p id="valor-pago-nota" className={`mt-2 text-sm ${errores.valor ? 'font-medium text-peligro' : 'text-tinta-suave'}`}>
          {errores.valor ??
            (aCentavos(sumarDecimales([sugerido.fuente, sugerido.ica])) > 0n
              ? 'Sugerido: lo que falta, menos las retenciones que este cliente suele descontar.'
              : 'Sugerido: todo lo que falta. Cámbielo si fue un abono.')}
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
          <Boton variante="enlace" onClick={usarSugerido}>
            Usar lo sugerido
          </Boton>
          <Boton
            variante="enlace"
            aria-expanded={verRetenciones}
            aria-controls="retenciones-pago"
            onClick={() => setVerRetenciones((v) => !v)}
          >
            {verRetenciones ? 'Ocultar retenciones' : 'El cliente descontó retenciones'}
          </Boton>
        </div>
        {verRetenciones && (
          <div id="retenciones-pago" className="mt-4 grid gap-3 border-t border-borde pt-4 sm:grid-cols-3 motion-safe:animate-aparecer">
            <Monto etiqueta="Retención en la fuente" valor={fuente} onCambio={setFuente} />
            <Monto etiqueta="Retención de ICA" valor={ica} onCambio={setIca} />
            <Monto etiqueta="Otros descuentos" valor={otras} onCambio={setOtras} />
          </div>
        )}
      </section>

      <fieldset>
        <legend className="mb-2 font-medium">¿Cómo pagó?</legend>
        <div className="grid grid-cols-3 gap-2">
          {MEDIOS_RECAUDO.map((m) => (
            <label
              key={m.valor}
              className="flex min-h-16 cursor-pointer flex-col justify-center rounded-lg border border-borde px-3 py-2 transition-colors duration-150 hover:border-tinta has-checked:border-tinta has-checked:bg-tinta has-checked:text-sobre-acento has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-tinta"
            >
              <input
                type="radio"
                name="medio-pago"
                value={m.valor}
                checked={medio === m.valor}
                onChange={() => setMedio(m.valor)}
                className="sr-only"
                aria-label={m.etiqueta}
              />
              <span className="font-medium">{MEDIOS_CORTOS[m.valor].titulo}</span>
              <span className="text-sm opacity-75">{MEDIOS_CORTOS[m.valor].detalle}</span>
            </label>
          ))}
        </div>
        {esCanje && (
          <p className="mt-2 text-sm text-tinta-suave">Un canje salda lo que debe, pero no cuenta como dinero que entró.</p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <CampoFecha
          etiqueta={esCanje ? 'Fecha del canje' : 'Fecha en que entró'}
          obligatorio
          valor={fecha}
          onCambio={setFecha}
          error={errores.fecha}
        />
        {medio === 'BANCO' && (
          <CampoSelect
            etiqueta="¿A qué cuenta entró?"
            obligatorio
            opcionVacia="Elija la cuenta"
            opciones={(cuentas ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
            value={cuenta}
            onChange={(e) => setCuenta(e.target.value)}
            error={errores.cuenta}
          />
        )}
        <div className={medio === 'BANCO' ? 'sm:col-span-2' : ''}>
          <CampoTexto
            etiqueta={esCanje ? 'Qué se recibió' : 'Referencia'}
            placeholder={
              medio === 'BANCO' ? 'Ej.: número de la transferencia' : esCanje ? 'Ej.: productos para la sesión' : 'Ej.: recibo 015'
            }
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
          />
        </div>
      </div>

      <p aria-live="polite" className="flex items-start gap-2 rounded-lg border border-borde bg-sutil p-3">
        <Icono nombre={pasa ? 'alerta' : aCentavos(queda) === 0n ? 'exito' : 'info'} className="mt-0.5 size-5 shrink-0" />
        <span>
          {pasa ? (
            <>Lo escrito pasa lo que falta por cobrar en {formatoPesos(restarDecimales(cubre, d.saldo))}.</>
          ) : aCentavos(queda) === 0n ? (
            <>
              Con este pago, <strong>{d.numero} queda pagada</strong>.
            </>
          ) : (
            <>
              Queda <strong>abonada</strong>: faltarán <strong className="tabular-nums">{formatoPesos(queda)}</strong>.
            </>
          )}
        </span>
      </p>

      {onVarias && (
        <Boton variante="enlace" onClick={onVarias}>
          ¿Pagó varias facturas juntas?
        </Boton>
      )}

      <div className="sticky -bottom-5 -mx-6 -mb-5 flex items-center justify-end gap-3 border-t border-borde bg-superficie/95 px-6 py-4 backdrop-blur">
        <Boton variante="secundario" onClick={onCancelar}>
          Volver
        </Boton>
        <Boton type="submit" icono="aprobar" cargando={registrar.isPending} className="flex-1 sm:flex-none">
          {esCanje ? 'Registrar el canje' : 'Registrar el pago'}
        </Boton>
      </div>
    </form>
  )
}

function Monto({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (v: string) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-tinta-suave">{etiqueta}</span>
      <EntradaDinero aria-label={etiqueta} valor={valor} onCambio={(v) => onCambio(v || '0')} />
    </label>
  )
}
