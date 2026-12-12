import { useMemo, useRef, useState, type DragEvent } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoSelect } from '../../components/CampoSelect'
import { Casilla } from '../../components/Casilla'
import { Icono } from '../../components/Icono'
import { Insignia, type Tono } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { PanelLateral } from '../../components/PanelLateral'
import { Pestanas } from '../../components/Pestanas'
import { formatoPesos } from '../../lib/formato'
import { useLeerDianLote, useRegistrarDianLote } from './api'
import { DetalleDian, MensajesDian } from './DetalleDian'
import { PanelDocumento } from './PanelDocumento'
import { ACEPTA_DIAN, TRABAJO_NUEVO, type Eleccion, type EstadoLote, type FilaLote, type LecturaLote, type ResultadoLote } from './types'

const ESTADO: Record<EstadoLote, { etiqueta: string; tono: Tono }> = {
  LISTA: { etiqueta: 'Lista', tono: 'exito' },
  ELEGIR: { etiqueta: 'Falta elegir el trabajo', tono: 'acento' },
  YA_REGISTRADA: { etiqueta: 'Ya estaba registrada', tono: 'neutro' },
  BLOQUEADA: { etiqueta: 'No se puede registrar', tono: 'peligro' },
  ERROR: { etiqueta: 'No se pudo leer', tono: 'peligro' },
}

type Filtro = 'todas' | 'registrar' | 'problemas' | 'registradas'

const DEL_FILTRO: Record<Filtro, EstadoLote[]> = {
  todas: ['LISTA', 'ELEGIR', 'BLOQUEADA', 'ERROR', 'YA_REGISTRADA'],
  registrar: ['LISTA', 'ELEGIR'],
  problemas: ['BLOQUEADA', 'ERROR'],
  registradas: ['YA_REGISTRADA'],
}

type Fila = Exclude<FilaLote, { estado: 'ERROR' }>

/** Qué se muestra: elegir archivos, revisar lo leído, escribir a mano o ajustar una factura en el formulario. */
type Vista = { paso: 'cargar' } | { paso: 'revisar' } | { paso: 'a-mano' } | { paso: 'ajustar'; fila: Fila }

interface Props {
  onCerrar: () => void
  /** Al registrar una a mano (el panel se cierra). */
  onListo: (mensaje: string) => void
}

/**
 * «Registrar facturas» (E5-3, T-55): un solo lugar para una o muchas. Se sueltan o eligen los archivos de la DIAN
 * (.xml, el .zip que llega con la factura o un .zip con muchas); el sistema lee cada factura, la revisa y elige el
 * trabajo cuando uno coincide. La persona revisa y registra con un clic. Si una factura necesita más (repartirla en
 * varios trabajos, cambiar el plazo) se abre en el formulario. Sin archivo (cuentas de cobro de JB) se escribe a mano.
 */
export function RegistrarFacturas({ onCerrar, onListo }: Props) {
  const entrada = useRef<HTMLInputElement>(null)
  const leer = useLeerDianLote()
  const registrar = useRegistrarDianLote()
  const [vista, setVista] = useState<Vista>({ paso: 'cargar' })
  const [arrastrando, setArrastrando] = useState(false)
  const [archivos, setArchivos] = useState<File[]>([])
  const [lote, setLote] = useState<LecturaLote | null>(null)
  const [elecciones, setElecciones] = useState<Record<string, Eleccion | null>>({})
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  /** Las que se registraron desde el formulario («Ajustar»): ya no van en el registro de todas. */
  const [aparte, setAparte] = useState<Record<string, string>>({})
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [resultados, setResultados] = useState<ResultadoLote[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function cargar(lista: File[]) {
    if (lista.length === 0) return
    setError(null)
    setResultados(null)
    try {
      const leido = await leer.mutateAsync(lista)
      const iniciales: Record<string, Eleccion | null> = {}
      const listas = new Set<string>()
      for (const fila of leido.filas) {
        if (fila.estado === 'LISTA' || fila.estado === 'ELEGIR') {
          iniciales[fila.clave] = fila.proyecto_sugerido
          if (fila.estado === 'LISTA') listas.add(fila.clave)
        }
      }
      setArchivos(lista)
      setLote(leido)
      setElecciones(iniciales)
      setMarcadas(listas)
      setAparte({})
      setFiltro('todas')
      setVista({ paso: 'revisar' })
    } catch (e) {
      setError(erroresDeApi(e).general)
    } finally {
      if (entrada.current) entrada.current.value = ''
    }
  }

  function soltar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setArrastrando(false)
    void cargar(Array.from(e.dataTransfer.files))
  }

  function elegirTrabajo(clave: string, proyecto: Eleccion | null) {
    setElecciones((actual) => ({ ...actual, [clave]: proyecto }))
    marcar(clave, proyecto !== null)
  }

  function marcar(clave: string, si: boolean) {
    setMarcadas((actual) => {
      const nuevas = new Set(actual)
      if (si) nuevas.add(clave)
      else nuevas.delete(clave)
      return nuevas
    })
  }

  const aRegistrar = useMemo(() => {
    const salida: Record<string, Eleccion> = {}
    for (const clave of marcadas) {
      const proyecto = elecciones[clave]
      if (proyecto && !(clave in aparte)) salida[clave] = proyecto
    }
    return salida
  }, [marcadas, elecciones, aparte])
  const cuantas = Object.keys(aRegistrar).length

  async function registrarTodas() {
    if (cuantas === 0) return
    setError(null)
    try {
      const { resultados: hechos } = await registrar.mutateAsync({ archivos, elecciones: aRegistrar })
      setResultados(hechos)
      const bien = hechos.filter((r) => r.estado === 'REGISTRADA').length
      if (bien > 0) notificar(bien === 1 ? 'Listo: se registró 1 factura.' : `Listo: se registraron ${bien} facturas.`)
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  function empezarDeNuevo() {
    setLote(null)
    setArchivos([])
    setResultados(null)
    setError(null)
    setVista({ paso: 'cargar' })
  }

  // --- Escribir a mano o ajustar una factura: el formulario de siempre ---
  if (vista.paso === 'a-mano') {
    return <PanelDocumento sinDian onCerrar={() => setVista({ paso: 'cargar' })} onListo={onListo} />
  }
  if (vista.paso === 'ajustar') {
    const { fila } = vista
    return (
      <PanelDocumento
        lecturaInicial={fila}
        subtitulo="Ajusta lo que necesites (por ejemplo, repartirla en varios trabajos) y regístrala. Luego vuelve a la lista."
        onCerrar={() => setVista({ paso: 'revisar' })}
        onListo={(mensaje) => {
          setAparte((actual) => ({ ...actual, [fila.clave]: mensaje }))
          marcar(fila.clave, false)
          notificar(mensaje)
          setVista({ paso: 'revisar' })
        }}
      />
    )
  }

  const selector = (
    <input
      ref={entrada}
      type="file"
      multiple
      accept={ACEPTA_DIAN}
      className="sr-only"
      aria-label="Archivos de las facturas de la DIAN"
      onChange={(e) => void cargar(Array.from(e.target.files ?? []))}
    />
  )

  // --- Paso 1: elegir los archivos ---
  if (vista.paso === 'cargar' || !lote) {
    return (
      <PanelLateral
        abierto
        titulo="Registrar facturas"
        subtitulo="La factura se hace en la DIAN. Aquí se anota para saber cuánto te deben."
        onCerrar={onCerrar}
      >
        {selector}
        <div className="space-y-5">
          {error && <Aviso tono="peligro">{error}</Aviso>}
          <div
            role="button"
            tabIndex={0}
            aria-label="Elegir los archivos de las facturas"
            aria-busy={leer.isPending}
            onClick={() => !leer.isPending && entrada.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !leer.isPending) {
                e.preventDefault()
                entrada.current?.click()
              }
            }}
            onDragOver={(e) => {
              e.preventDefault()
              setArrastrando(true)
            }}
            onDragLeave={() => setArrastrando(false)}
            onDrop={soltar}
            className={`flex cursor-pointer flex-col items-center gap-3 rounded-xl border-2 border-dashed p-8 text-center transition-colors motion-safe:duration-150 ${
              arrastrando ? 'border-acento bg-acento-suave' : 'border-borde-fuerte bg-sutil hover:border-acento hover:bg-acento-suave'
            }`}
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-acento-suave text-acento">
              <Icono nombre={leer.isPending ? 'cargando' : 'subir'} className={`size-7 ${leer.isPending ? 'motion-safe:animate-spin' : ''}`} />
            </span>
            {leer.isPending ? (
              <p className="font-semibold">Leyendo las facturas…</p>
            ) : (
              <>
                <p className="text-lg font-semibold">{arrastrando ? 'Suéltalas aquí' : 'Arrastra aquí las facturas de la DIAN'}</p>
                <p className="text-sm text-tinta-suave">
                  o <span className="font-medium text-acento underline underline-offset-2">toca para elegirlas</span> ·
                  .zip o .xml, una o varias
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-4">
            <p className="text-sm text-tinta-suave">
              ¿Es una cuenta de cobro (JB) o no tienes el archivo?
            </p>
            <Boton variante="secundario" icono="editar" onClick={() => setVista({ paso: 'a-mano' })}>
              Escribirla a mano
            </Boton>
          </div>
        </div>
      </PanelLateral>
    )
  }

  // --- Paso 2: revisar y registrar ---
  const r = lote.resumen
  const una = lote.filas.length === 1
  const visibles = lote.filas.filter((f) => DEL_FILTRO[filtro].includes(f.estado))
  const yaAparte = Object.keys(aparte).length

  const pie = resultados ? (
    <div className="flex flex-wrap justify-end gap-3">
      <Boton variante="secundario" icono="subir" onClick={empezarDeNuevo}>
        Cargar más facturas
      </Boton>
      <Boton onClick={onCerrar}>Terminar</Boton>
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Boton variante="secundario" icono="volver" onClick={empezarDeNuevo} disabled={registrar.isPending}>
        Cargar otros archivos
      </Boton>
      {cuantas === 0 && yaAparte === 0 && (
        <p className="flex-1 text-sm text-tinta-suave" role="status">
          {r.LISTA + r.ELEGIR === 0
            ? una
              ? 'Todavía no se puede registrar: resuelve lo que dice el mensaje en rojo.'
              : 'Ninguna se puede registrar todavía: resuelve lo que dicen los mensajes en rojo.'
            : 'Elige el trabajo de las facturas que quieres registrar.'}
        </p>
      )}
      {cuantas > 0 || yaAparte === 0 ? (
        <Boton
          icono="aprobar"
          onClick={() => void registrarTodas()}
          disabled={cuantas === 0}
          cargando={registrar.isPending}
          textoCargando="Registrando…"
        >
          {cuantas === 1 ? 'Registrar 1 factura' : cuantas === 0 ? 'Registrar' : `Registrar ${cuantas} facturas`}
        </Boton>
      ) : (
        <Boton onClick={onCerrar}>Terminar</Boton>
      )}
    </div>
  )

  return (
    <PanelLateral
      abierto
      ancho="amplio"
      titulo={una ? 'Revisa la factura' : 'Revisa las facturas'}
      subtitulo={archivos.map((a) => a.name).join(', ')}
      onCerrar={onCerrar}
      pie={pie}
    >
      {selector}
      <div className="space-y-4">
        {error && <Aviso tono="peligro">{error}</Aviso>}

        {resultados ? (
          <Resultados resultados={resultados} />
        ) : (
          <>
            <Resumen lote={lote} />
            {!una && (
              <Pestanas<Filtro>
                variante="filtro"
                etiqueta="Qué facturas ver"
                valor={filtro}
                onCambio={setFiltro}
                opciones={[
                  { valor: 'todas', etiqueta: 'Todas', conteo: lote.filas.length },
                  { valor: 'registrar', etiqueta: 'Para registrar', conteo: r.LISTA + r.ELEGIR },
                  { valor: 'problemas', etiqueta: 'Con problemas', conteo: r.BLOQUEADA + r.ERROR, tono: 'alerta' },
                  { valor: 'registradas', etiqueta: 'Ya registradas', conteo: r.YA_REGISTRADA },
                ]}
              />
            )}
            <ul className="space-y-3">
              {visibles.map((fila) => (
                <FilaFactura
                  key={fila.clave}
                  fila={fila}
                  compacto={!una}
                  proyecto={elecciones[fila.clave] ?? null}
                  marcada={marcadas.has(fila.clave)}
                  registradaAparte={aparte[fila.clave]}
                  onProyecto={(p) => elegirTrabajo(fila.clave, p)}
                  onMarcar={(si) => marcar(fila.clave, si)}
                  onAjustar={(f) => setVista({ paso: 'ajustar', fila: f })}
                />
              ))}
              {visibles.length === 0 && <li className="text-sm text-tinta-suave">No hay facturas en este grupo.</li>}
            </ul>
          </>
        )}
      </div>
    </PanelLateral>
  )
}

/** Una frase que dice qué encontró, en vez de obligar a contar tarjetas. */
function Resumen({ lote }: { lote: LecturaLote }) {
  const r = lote.resumen
  const total = lote.filas.length
  const partes = [
    r.LISTA && `${r.LISTA} ${r.LISTA === 1 ? 'lista' : 'listas'} para registrar`,
    r.ELEGIR && `${r.ELEGIR} ${r.ELEGIR === 1 ? 'necesita' : 'necesitan'} que elijas el trabajo`,
    r.YA_REGISTRADA && `${r.YA_REGISTRADA} ya ${r.YA_REGISTRADA === 1 ? 'estaba registrada' : 'estaban registradas'}`,
    r.BLOQUEADA + r.ERROR && `${r.BLOQUEADA + r.ERROR} con problemas`,
  ].filter(Boolean)
  return (
    <div className="rounded-lg bg-sutil p-3 text-sm">
      <p>
        <strong>
          {total === 1 ? 'Se leyó 1 factura' : `Se leyeron ${total} facturas`}
        </strong>
        {total > 1 && partes.length > 0 && `: ${partes.join(', ')}.`}
      </p>
      {lote.ignorados.length > 0 && (
        <p className="text-tinta-suave">
          {lote.ignorados.length === 1 ? 'Se ignoró 1 archivo' : `Se ignoraron ${lote.ignorados.length} archivos`} que no son
          facturas (PDF u otros).
        </p>
      )}
    </div>
  )
}

function FilaFactura({
  fila,
  compacto,
  proyecto,
  marcada,
  registradaAparte,
  onProyecto,
  onMarcar,
  onAjustar,
}: {
  fila: FilaLote
  compacto: boolean
  proyecto: Eleccion | null
  marcada: boolean
  registradaAparte?: string
  onProyecto: (p: Eleccion | null) => void
  onMarcar: (si: boolean) => void
  onAjustar: (fila: Fila) => void
}) {
  const estado = ESTADO[fila.estado]
  if (fila.estado === 'ERROR') {
    return (
      <li className="space-y-2 rounded-xl border border-borde bg-superficie p-4">
        <Encabezado titulo={fila.archivo} estado={estado} />
        <Aviso tono="peligro">{fila.error}</Aviso>
      </li>
    )
  }
  const numero = fila.plataforma.numero || fila.factura.numero
  if (registradaAparte) {
    return (
      <li className="space-y-2 rounded-xl border border-borde bg-superficie p-4">
        <Encabezado titulo={`Factura ${numero}`} detalle={fila.archivo} estado={{ etiqueta: 'Registrada', tono: 'exito' }} />
        <p className="text-sm text-tinta-suave">{registradaAparte}</p>
      </li>
    )
  }
  const sePuede = fila.estado === 'LISTA' || fila.estado === 'ELEGIR'
  const { plataforma } = fila
  // Lo que falta en la plataforma se crea solo al registrar (D-41): no hay trabajo que elegir.
  const crear = plataforma.crear
  const soloNuevo = crear !== null && plataforma.proyectos.length === 0
  return (
    <li
      className={`space-y-3 rounded-xl border bg-superficie p-4 ${marcada ? 'border-acento/40 shadow-tarjeta' : 'border-borde'}`}
    >
      <Encabezado titulo={`Factura ${numero}`} detalle={fila.archivo} estado={estado} />
      <DetalleDian lectura={fila} compacto={compacto} />
      {sePuede && (
        <div className="space-y-3 rounded-lg bg-sutil p-3">
          {soloNuevo ? (
            <p className="flex items-start gap-2 text-sm">
              <Icono nombre="info" className="mt-0.5 size-4 shrink-0 text-acento" />
              <span>
                Al registrar se crea{' '}
                {crear.cliente ? (
                  <>
                    el cliente <strong>{crear.cliente.nombre}</strong> (NIT {crear.cliente.numero_documento}) con los datos
                    de la factura, y{' '}
                  </>
                ) : null}
                un trabajo de <strong>{formatoPesos(fila.factura.subtotal)}</strong> antes de IVA.
              </span>
            </p>
          ) : (
            <CampoSelect
              etiqueta={`Trabajo de la factura ${numero}`}
              opcionVacia="Elige el trabajo"
              value={proyecto === null ? '' : String(proyecto)}
              onChange={(e) =>
                onProyecto(e.target.value === '' ? null : e.target.value === TRABAJO_NUEVO ? TRABAJO_NUEVO : Number(e.target.value))
              }
              opciones={[
                ...plataforma.proyectos.map((p) => ({
                  valor: String(p.id),
                  etiqueta: `${p.nombre} · falta por facturar ${formatoPesos(p.por_facturar)}${p.coincide ? ' (coincide)' : ''}`,
                })),
                { valor: TRABAJO_NUEVO, etiqueta: `Un trabajo nuevo de ${formatoPesos(fila.factura.subtotal)} (se crea solo)` },
              ]}
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Casilla
              etiqueta={`Registrar ${numero}`}
              checked={marcada}
              disabled={proyecto === null}
              onChange={(e) => onMarcar(e.target.checked)}
            />
            {plataforma.cliente && plataforma.proyectos.length > 0 && (
              <Boton variante="secundario" tamano="sm" icono="editar" onClick={() => onAjustar(fila)}>
                Ajustar en el formulario
              </Boton>
            )}
          </div>
          {fila.estado === 'ELEGIR' && (
            <p className="text-xs text-tinta-suave">
              ¿Cubre varios trabajos? Usa «Ajustar en el formulario» para repartirla.
            </p>
          )}
        </div>
      )}
      <MensajesDian lectura={fila} />
    </li>
  )
}
function Encabezado({ titulo, detalle, estado }: { titulo: string; detalle?: string; estado: { etiqueta: string; tono: Tono } }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="min-w-0 font-semibold">
        {titulo}
        {detalle && <span className="block truncate text-xs font-normal text-tinta-suave">{detalle}</span>}
      </p>
      <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
    </div>
  )
}

function Resultados({ resultados }: { resultados: ResultadoLote[] }) {
  const bien = resultados.filter((r) => r.estado === 'REGISTRADA')
  const mal = resultados.filter((r) => r.estado === 'ERROR')
  return (
    <div className="space-y-3">
      {bien.length > 0 && (
        <Aviso tono="exito" titulo={bien.length === 1 ? 'Se registró 1 factura' : `Se registraron ${bien.length} facturas`}>
          <ul className="mt-1 space-y-0.5">
            {bien.map((r) => (
              <li key={r.clave}>{r.mensaje}</li>
            ))}
          </ul>
        </Aviso>
      )}
      {mal.length > 0 && (
        <Aviso tono="peligro" titulo={mal.length === 1 ? '1 factura no se registró' : `${mal.length} facturas no se registraron`}>
          <ul className="mt-1 space-y-0.5">
            {mal.map((r) => (
              <li key={r.clave}>
                {r.numero || r.archivo}: {r.mensaje}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
    </div>
  )
}
