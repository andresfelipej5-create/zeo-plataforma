import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { Casilla } from '../../components/Casilla'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { useMedia } from '../../lib/useMedia'
import { useCliente } from '../clientes/api'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { cuerpoCotizacion, useNumeroSugerido, useVistaPrevia } from './api'
import { faltantes } from './datosEditor'
import { ItemsCotizacion } from './ItemsCotizacion'
import { ResumenTotales, type DatosResumen } from './ResumenTotales'
import { SelectorCliente } from './SelectorCliente'
import type { EncabezadoCotizacion, FilaItem } from './types'

export type CuerpoCotizacion = ReturnType<typeof cuerpoCotizacion>

export interface DatosEditor {
  encabezado: EncabezadoCotizacion
  filas: FilaItem[]
  /** Nombre para mostrar el cliente elegido antes de que cargue la lista. */
  clienteNombre?: string
}

interface Props {
  inicial: DatosEditor
  /** Debe lanzar el error de la API si no se pudo guardar (para mostrarlo en los campos). */
  onGuardar: (cuerpo: CuerpoCotizacion) => Promise<void>
  soloLectura?: boolean
  textoBoton?: string
  /** Totales guardados (cotización ya enviada/aprobada): se muestran sin pedir vista previa. */
  totalesGuardados?: DatosResumen
  /** Avisa si hay cambios sin guardar (para bloquear las acciones de estado). */
  onCambiosPendientes?: (pendientes: boolean) => void
  /** Número ya asignado. Si no hay (cotización nueva), se muestra el que tendrá al guardar. */
  numero?: string
}

const SIN_ERRORES: ErroresFormulario = { campos: {}, general: null }

const EMPRESAS: { valor: CodigoEmpresa; titulo: string; detalle: string }[] = [
  { valor: 'ZEO', titulo: 'ZËO SAS', detalle: 'Empresa. Cobra IVA.' },
  { valor: 'JB', titulo: 'JB', detalle: 'Johan como persona natural. Sin IVA.' },
]

function soloDigitos(texto: string) {
  return texto.replace(/\D/g, '').slice(0, 4)
}

/** Sección numerada del formulario. La guía corta de qué hacer en ella va en su ⓘ (UX_UI.md §7). */
function Paso({
  numero,
  titulo,
  guia,
  children,
}: {
  numero: number
  titulo: string
  guia: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`paso-${numero}`} className="rounded-xl border border-borde bg-superficie p-5 sm:p-6">
      <div className="flex items-center gap-1">
        <h2 id={`paso-${numero}`} className="flex items-center gap-3 text-lg font-semibold">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-marca font-semibold text-sobre-marca tabular-nums">
            {numero}
          </span>
          {titulo}
        </h2>
        <Ayuda sobre={titulo}>{guia}</Ayuda>
      </div>
      <div className="mt-4 space-y-5">{children}</div>
    </section>
  )
}

/** Formulario de cotización en 4 pasos, con totales calculados por el servidor mientras se escribe. */
export function CotizacionEditor({
  inicial,
  onGuardar,
  soloLectura = false,
  textoBoton = 'Guardar',
  totalesGuardados,
  onCambiosPendientes,
  numero,
}: Props) {
  const esNueva = numero === undefined
  const [encabezado, setEncabezado] = useState(inicial.encabezado)
  const [filas, setFilas] = useState(inicial.filas)
  const [clienteNombre, setClienteNombre] = useState(inicial.clienteNombre ?? '')
  const [errores, setErrores] = useState<ErroresFormulario>(SIN_ERRORES)
  const [guardando, setGuardando] = useState(false)
  // Sin la columna de totales al lado (celular y pantallas medianas), el total y «Guardar» van en una barra fija abajo.
  const angosto = useMedia('(max-width: 1279px)')
  const { data: cliente } = useCliente(encabezado.cliente)
  const sugerido = useNumeroSugerido(encabezado.empresa, encabezado.fecha, esNueva && !soloLectura)

  const cambiar = <K extends keyof EncabezadoCotizacion>(campo: K, valor: EncabezadoCotizacion[K]) =>
    setEncabezado((d) => ({ ...d, [campo]: valor }))
  const e = errores.campos

  // Al elegir un cliente se llenan solos su contacto (si tiene uno solo) y su plazo de pago habitual.
  // En una cotización ya guardada no se cambia nada de lo que ya tiene.
  const [clienteCompletado, setClienteCompletado] = useState(esNueva ? null : inicial.encabezado.cliente)
  if (cliente && cliente.id === encabezado.cliente && clienteCompletado !== cliente.id && !soloLectura) {
    setClienteCompletado(cliente.id)
    const activos = cliente.contactos.filter((c) => c.activo)
    setEncabezado((d) => ({
      ...d,
      contacto: d.contacto ?? (activos.length === 1 ? activos[0].id : null),
      plazo_pago_dias: cliente.dias_pago !== null ? String(cliente.dias_pago) : d.plazo_pago_dias,
    }))
  }

  const cuerpo = useMemo(() => cuerpoCotizacion(encabezado, filas), [encabezado, filas])
  const textoCuerpo = JSON.stringify(cuerpo)
  const textoInicial = useMemo(() => JSON.stringify(cuerpoCotizacion(inicial.encabezado, inicial.filas)), [inicial])
  const pendientes = textoCuerpo !== textoInicial

  useEffect(() => {
    onCambiosPendientes?.(pendientes)
  }, [pendientes, onCambiosPendientes])

  // Vista previa: se pide al servidor cuando se deja de escribir (el frontend no calcula dinero).
  const textoPrevia = useDebounce(textoCuerpo, 400)
  const pedirPrevia = !soloLectura && filas.length > 0 && Boolean(encabezado.fecha)
  const previa = useVistaPrevia(pedirPrevia ? (JSON.parse(textoPrevia) as CuerpoCotizacion) : null)
  const datosResumen = soloLectura ? totalesGuardados : pedirPrevia ? previa.data : undefined
  const calculando = pedirPrevia && (previa.isFetching || textoPrevia !== textoCuerpo)
  const totalesItems = soloLectura
    ? filas.map((f) => f.valor_total ?? '0')
    : textoPrevia === textoCuerpo
      ? previa.data?.totales_items
      : undefined
  const porHacer = soloLectura ? [] : faltantes(encabezado, filas)

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    setErrores(SIN_ERRORES)
    setGuardando(true)
    try {
      await onGuardar(cuerpo)
    } catch (error) {
      setErrores(erroresDeApi(error))
    } finally {
      setGuardando(false)
    }
  }

  const contactos = (cliente?.contactos ?? []).filter((c) => c.activo || c.id === encabezado.contacto)
  const numeroVisible = numero ?? sugerido.data?.numero

  return (
    <form onSubmit={enviar} noValidate className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <div className="min-w-0 space-y-6">
        {/* En una cotización guardada el número ya está en el título: repetirlo solo agregaba ruido. */}
        {esNueva && (
          <p className="text-sm text-tinta-suave">
            {numeroVisible && (
              <>
                Quedará con el <strong className="text-tinta">N.º {numeroVisible}</strong> al guardar.{' '}
              </>
            )}
            Valores en <strong className="text-tinta">pesos colombianos (COP)</strong>.
          </p>
        )}

        {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}

        <fieldset disabled={soloLectura} className="space-y-6">
          <Paso
            numero={1}
            titulo="¿Para quién es?"
            guia={
              esNueva
                ? 'Elige quién cotiza y busca el cliente escribiendo parte de su nombre. Si es nuevo, escribe el nombre completo y toca «Crear».'
                : 'La empresa no se cambia después de crear la cotización. Si te equivocaste, duplícala.'
            }
          >
            <div role="radiogroup" aria-label="Empresa que cotiza" className="grid gap-3 sm:grid-cols-2">
              {EMPRESAS.map((emp) => {
                const elegida = encabezado.empresa === emp.valor
                return (
                  <label
                    key={emp.valor}
                    className={`flex min-h-11 items-start gap-3 rounded-lg border p-4 transition-colors ${
                      elegida ? 'border-acento bg-acento/5' : 'border-borde'
                    } ${esNueva && !soloLectura ? 'cursor-pointer hover:border-acento' : 'opacity-80'}`}
                  >
                    <input
                      type="radio"
                      name="empresa"
                      value={emp.valor}
                      checked={elegida}
                      disabled={!esNueva}
                      onChange={() => cambiar('empresa', emp.valor)}
                      className="mt-1 size-5 accent-acento"
                    />
                    <span>
                      <span className="block font-medium">{emp.titulo}</span>
                      <span className="block text-sm text-tinta-suave">{emp.detalle}</span>
                    </span>
                  </label>
                )
              })}
            </div>
            {e.empresa && <p className="text-sm text-peligro">{e.empresa}</p>}
            <div className="grid gap-5 sm:grid-cols-2">
              <SelectorCliente
                valor={encabezado.cliente}
                etiquetaValor={clienteNombre || cliente?.nombre}
                error={e.cliente}
                disabled={soloLectura}
                onCambio={(id, nombre) => {
                  setClienteNombre(nombre)
                  setEncabezado((d) => ({ ...d, cliente: id, contacto: null }))
                }}
              />
              <CampoSelect
                etiqueta="Contacto (quién la recibe)"
                opcionVacia={encabezado.cliente ? 'Sin contacto' : 'Primero elige el cliente'}
                opciones={contactos.map((c) => ({
                  valor: String(c.id),
                  etiqueta: c.cargo ? `${c.nombre} · ${c.cargo}` : c.nombre,
                }))}
                value={encabezado.contacto === null ? '' : String(encabezado.contacto)}
                disabled={!encabezado.cliente}
                onChange={(ev) => cambiar('contacto', ev.target.value ? Number(ev.target.value) : null)}
                error={e.contacto}
              />
            </div>
            <div className="max-w-xs">
              <CampoFecha
                etiqueta="Fecha de la cotización"
                obligatorio
                valor={encabezado.fecha}
                onCambio={(v) => cambiar('fecha', v)}
                error={e.fecha}
              />
            </div>
          </Paso>

          <Paso
            numero={2}
            titulo="¿Qué trabajo es?"
            guia="Escribe la marca o proyecto del cliente y en pocas palabras qué se va a hacer. Lo demás es opcional."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <CampoTexto
                etiqueta="Marca o proyecto"
                placeholder="p. ej. Campaña Navidad"
                value={encabezado.referencia}
                maxLength={150}
                onChange={(ev) => cambiar('referencia', ev.target.value)}
                error={e.referencia}
              />
              <CampoTexto
                etiqueta="Trabajo"
                placeholder="p. ej. Fotos en estudio"
                value={encabezado.trabajo}
                maxLength={200}
                onChange={(ev) => cambiar('trabajo', ev.target.value)}
                error={e.trabajo}
              />
            </div>
            <details
              className="group rounded-lg border border-borde px-4 py-2"
              open={Boolean(
                encabezado.territorio || encabezado.tiempo || encabezado.medios || encabezado.concepto_general,
              )}
            >
              <summary className="min-h-9 cursor-pointer py-1 text-sm font-medium text-acento">
                Más detalles (opcional): territorio, tiempo, medios
              </summary>
              <div className="mt-3 space-y-5 pb-2">
                <div className="grid gap-5 sm:grid-cols-3">
                  <CampoTexto
                    etiqueta="Territorio"
                    placeholder="p. ej. Colombia"
                    value={encabezado.territorio}
                    maxLength={80}
                    onChange={(ev) => cambiar('territorio', ev.target.value)}
                    error={e.territorio}
                  />
                  <CampoTexto
                    etiqueta="Tiempo de uso"
                    placeholder="p. ej. 1 año"
                    value={encabezado.tiempo}
                    maxLength={80}
                    onChange={(ev) => cambiar('tiempo', ev.target.value)}
                    error={e.tiempo}
                  />
                  <CampoTexto
                    etiqueta="Medios"
                    placeholder="p. ej. Redes sociales"
                    value={encabezado.medios}
                    maxLength={80}
                    onChange={(ev) => cambiar('medios', ev.target.value)}
                    error={e.medios}
                  />
                </div>
                <CampoTexto
                  etiqueta="Concepto general"
                  value={encabezado.concepto_general}
                  maxLength={200}
                  onChange={(ev) => cambiar('concepto_general', ev.target.value)}
                  error={e.concepto_general}
                />
              </div>
            </details>
          </Paso>
        </fieldset>

        <Paso
          numero={3}
          titulo="¿Qué se cobra?"
          guia={
            <>
              Agrega una línea por cada cosa que se cobra. El total de cada línea es <strong>cantidad × valor</strong>.
              Ejemplo: 2 asistentes × $ 500.000 = $ 1.000.000. Los días de trabajo solo le informan al cliente cuánto
              dura el trabajo; cada día de viaje suma el 50 % del valor.
            </>
          }
        >
          <ItemsCotizacion
            filas={filas}
            onCambio={setFilas}
            totales={totalesItems}
            errores={e}
            soloLectura={soloLectura}
          />
          {e.items && <p className="text-sm text-peligro">{e.items}</p>}
        </Paso>

        <fieldset disabled={soloLectura}>
          <Paso
            numero={4}
            titulo="Condiciones"
            guia="Normalmente no hay que cambiar nada aquí: ya vienen las condiciones de siempre."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <CampoTexto
                etiqueta="La oferta vale por (días)"
                inputMode="numeric"
                value={encabezado.validez_dias}
                onChange={(ev) => cambiar('validez_dias', soloDigitos(ev.target.value))}
                error={e.validez_dias}
              />
              <CampoTexto
                etiqueta="El cliente paga a (días)"
                inputMode="numeric"
                nota={cliente?.dias_pago != null ? 'Tomado de la ficha del cliente.' : undefined}
                value={encabezado.plazo_pago_dias}
                onChange={(ev) => cambiar('plazo_pago_dias', soloDigitos(ev.target.value))}
                error={e.plazo_pago_dias}
              />
            </div>
            <div className="flex items-center gap-1">
              <Casilla
                etiqueta="Sumar las retenciones al precio"
                checked={encabezado.sumar_retenciones}
                onChange={(ev) => cambiar('sumar_retenciones', ev.target.checked)}
              />
              <Ayuda sobre="Sumar las retenciones al precio">
                Márcala solo si el cliente pide que, después de sus retenciones, a ZËO le llegue el valor completo.
                (Regla por confirmar, P-08.)
              </Ayuda>
            </div>
            <AreaTexto
              etiqueta="Condiciones comerciales"
              rows={4}
              ayuda={esNueva ? 'Si lo deja vacío se ponen las condiciones de siempre.' : undefined}
              value={encabezado.condiciones}
              onChange={(ev) => cambiar('condiciones', ev.target.value)}
              error={e.condiciones}
            />
            <AreaTexto
              etiqueta="Notas internas (el cliente no las ve)"
              value={encabezado.notas}
              onChange={(ev) => cambiar('notas', ev.target.value)}
              error={e.notas}
            />
          </Paso>
        </fieldset>
      </div>

      <aside className="xl:sticky xl:top-20 xl:self-start">
        <div className="space-y-4 rounded-xl border border-borde bg-superficie p-5 shadow-sm">
          <h2 className="text-lg font-semibold">Totales (COP)</h2>
          {previa.isError && !soloLectura && (
            <p className="text-sm text-alerta">Revisa los números de los ítems para ver los totales.</p>
          )}
          <ResumenTotales
            datos={datosResumen}
            sumarRetenciones={encabezado.sumar_retenciones}
            calculando={calculando}
          />
          {porHacer.length > 0 && (
            // Lista de lo que falta, en tono neutro: no es un error, es la guía de qué llenar (antes salía en naranja
            // apenas se abría el formulario, como si algo estuviera mal).
            <div className="rounded-lg border border-borde bg-fondo p-3 text-sm">
              <p className="mb-1 font-medium">Para poder guardar falta:</p>
              <ul className="list-disc space-y-0.5 pl-5 text-tinta">
                {porHacer.slice(0, 6).map((f) => (
                  <li key={f}>{f}</li>
                ))}
                {porHacer.length > 6 && <li>y {porHacer.length - 6} más…</li>}
              </ul>
            </div>
          )}
          {!soloLectura && !angosto && (
            <div className="space-y-2">
              <Boton type="submit" cargando={guardando} className="w-full">
                {textoBoton}
              </Boton>
              {pendientes && <p className="text-center text-sm text-tinta-suave">Hay cambios sin guardar.</p>}
            </div>
          )}
        </div>
      </aside>

      {!soloLectura && angosto && (
        <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-4 border-t border-borde bg-superficie/95 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="min-w-0">
            <p className="text-sm text-tinta-suave">{pendientes ? 'Total · hay cambios sin guardar' : 'Total'}</p>
            <p className="text-xl font-semibold tabular-nums">{formatoPesos(datosResumen?.total ?? '0')}</p>
          </div>
          <Boton type="submit" cargando={guardando}>
            {textoBoton}
          </Boton>
        </div>
      )}
    </form>
  )
}
