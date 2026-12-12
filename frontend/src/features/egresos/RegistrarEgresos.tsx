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
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { useCategorias } from '../catalogos/api'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { ACEPTA_DIAN } from '../facturacion/types'
import { useProyectos } from '../proyectos/api'
import { useCategoriasEgreso, useLeerCompras, useRegistrarCompras } from './api'
import { PanelEgreso } from './PanelEgreso'
import {
  COSTO,
  destinoCompleto,
  EGRESO,
  NOMBRE_EMPRESA,
  type DestinoCompra,
  type EstadoCompra,
  type FilaCompra,
  type LecturaCompras,
  type ResultadoCompra,
} from './types'

const ESTADO: Record<EstadoCompra, { etiqueta: string; tono: Tono }> = {
  LISTA: { etiqueta: 'Lista', tono: 'exito' },
  ELEGIR: { etiqueta: 'Falta elegir la categoría', tono: 'acento' },
  YA_REGISTRADA: { etiqueta: 'Ya estaba registrada', tono: 'neutro' },
  BLOQUEADA: { etiqueta: 'No se puede registrar', tono: 'peligro' },
  ERROR: { etiqueta: 'No se pudo leer', tono: 'peligro' },
}

type Filtro = 'todas' | 'registrar' | 'problemas' | 'registradas'

const DEL_FILTRO: Record<Filtro, EstadoCompra[]> = {
  todas: ['LISTA', 'ELEGIR', 'BLOQUEADA', 'ERROR', 'YA_REGISTRADA'],
  registrar: ['LISTA', 'ELEGIR'],
  problemas: ['BLOQUEADA', 'ERROR'],
  registradas: ['YA_REGISTRADA'],
}

type Fila = Exclude<FilaCompra, { estado: 'ERROR' }>


interface Props {
  /** Empresa de la barra superior: se propone al registrar a mano. */
  empresaInicial: CodigoEmpresa | ''
  onCerrar: () => void
  /** Al registrar uno a mano (el panel se cierra). */
  onListo: (mensaje: string) => void
}

/**
 * «Registrar egresos» (T-56): un solo lugar para las facturas de los proveedores y para los egresos sin factura.
 * Se sueltan los archivos de la DIAN (.xml o .zip, uno o varios); el sistema lee cada factura, crea el proveedor si
 * falta y propone la categoría que se usó la última vez con ese proveedor. Cada factura va a Egresos (queda por pagar)
 * o es el costo de un trabajo. Sin archivo (impuestos, nómina, un pago suelto) se registra a mano.
 */
export function RegistrarEgresos({ empresaInicial, onCerrar, onListo }: Props) {
  const entrada = useRef<HTMLInputElement>(null)
  const leer = useLeerCompras()
  const registrar = useRegistrarCompras()
  const [aMano, setAMano] = useState(false)
  const [arrastrando, setArrastrando] = useState(false)
  const [archivos, setArchivos] = useState<File[]>([])
  const [lote, setLote] = useState<LecturaCompras | null>(null)
  const [destinos, setDestinos] = useState<Record<string, DestinoCompra>>({})
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [resultados, setResultados] = useState<ResultadoCompra[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function cargar(lista: File[]) {
    if (lista.length === 0) return
    setError(null)
    setResultados(null)
    try {
      const leido = await leer.mutateAsync(lista)
      const iniciales: Record<string, DestinoCompra> = {}
      const listas = new Set<string>()
      for (const fila of leido.filas) {
        if (fila.estado === 'LISTA' || fila.estado === 'ELEGIR') {
          iniciales[fila.clave] = fila.destino_sugerido
          if (fila.estado === 'LISTA') listas.add(fila.clave)
        }
      }
      setArchivos(lista)
      setLote(leido)
      setDestinos(iniciales)
      setMarcadas(listas)
      setFiltro('todas')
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

  function marcar(clave: string, si: boolean) {
    setMarcadas((actual) => {
      const nuevas = new Set(actual)
      if (si) nuevas.add(clave)
      else nuevas.delete(clave)
      return nuevas
    })
  }

  function cambiarDestino(clave: string, destino: DestinoCompra) {
    setDestinos((actual) => ({ ...actual, [clave]: destino }))
    marcar(clave, destinoCompleto(destino))
  }

  const aRegistrar = useMemo(() => {
    const salida: Record<string, DestinoCompra> = {}
    for (const clave of marcadas) if (destinoCompleto(destinos[clave])) salida[clave] = destinos[clave]
    return salida
  }, [marcadas, destinos])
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
  }

  if (aMano) {
    return <PanelEgreso empresaInicial={empresaInicial} onCerrar={() => setAMano(false)} onListo={onListo} />
  }

  const selector = (
    <input
      ref={entrada}
      type="file"
      multiple
      accept={ACEPTA_DIAN}
      className="sr-only"
      aria-label="Archivos de las facturas de los proveedores"
      onChange={(e) => void cargar(Array.from(e.target.files ?? []))}
    />
  )

  // --- Paso 1: elegir los archivos o registrar a mano ---
  if (!lote) {
    return (
      <PanelLateral
        abierto
        titulo="Registrar egresos"
        subtitulo="Facturas de proveedores o pagos sin factura."
        onCerrar={onCerrar}
      >
        {selector}
        <div className="space-y-5">
          {error && <Aviso tono="peligro">{error}</Aviso>}
          <div
            role="button"
            tabIndex={0}
            aria-label="Elegir los archivos de las facturas de los proveedores"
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
              <Icono
                nombre={leer.isPending ? 'cargando' : 'subir'}
                className={`size-7 ${leer.isPending ? 'motion-safe:animate-spin' : ''}`}
              />
            </span>
            {leer.isPending ? (
              <p className="font-semibold">Leyendo las facturas…</p>
            ) : (
              <>
                <p className="text-lg font-semibold">
                  {arrastrando ? 'Suéltalas aquí' : 'Arrastra aquí las facturas de los proveedores'}
                </p>
                <p className="text-sm text-tinta-suave">
                  o <span className="font-medium text-acento underline underline-offset-2">toca para elegirlas</span> ·
                  .zip o .xml, una o varias
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-4">
            <p className="text-sm text-tinta-suave">¿No tienes factura (impuestos, nómina, un pago suelto)?</p>
            <Boton variante="secundario" icono="editar" onClick={() => setAMano(true)}>
              Registrarlo a mano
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
      {cuantas === 0 && (
        <p className="flex-1 text-sm text-tinta-suave" role="status">
          {r.LISTA + r.ELEGIR === 0
            ? una
              ? 'Todavía no se puede registrar: resuelve lo que dice el mensaje en rojo.'
              : 'Ninguna se puede registrar todavía: resuelve lo que dicen los mensajes en rojo.'
            : 'Elige a dónde va cada factura que quieres registrar.'}
        </p>
      )}
      <Boton
        icono="aprobar"
        onClick={() => void registrarTodas()}
        disabled={cuantas === 0}
        cargando={registrar.isPending}
        textoCargando="Registrando…"
      >
        {cuantas === 1 ? 'Registrar 1 factura' : cuantas === 0 ? 'Registrar' : `Registrar ${cuantas} facturas`}
      </Boton>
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
                  destino={destinos[fila.clave]}
                  marcada={marcadas.has(fila.clave)}
                  onDestino={(d) => cambiarDestino(fila.clave, d)}
                  onMarcar={(si) => marcar(fila.clave, si)}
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

function Resumen({ lote }: { lote: LecturaCompras }) {
  const r = lote.resumen
  const total = lote.filas.length
  const partes = [
    r.LISTA && `${r.LISTA} ${r.LISTA === 1 ? 'lista' : 'listas'} para registrar`,
    r.ELEGIR && `${r.ELEGIR} ${r.ELEGIR === 1 ? 'necesita' : 'necesitan'} que elijas la categoría`,
    r.YA_REGISTRADA && `${r.YA_REGISTRADA} ya ${r.YA_REGISTRADA === 1 ? 'estaba registrada' : 'estaban registradas'}`,
    r.BLOQUEADA + r.ERROR && `${r.BLOQUEADA + r.ERROR} con problemas`,
  ].filter(Boolean)
  return (
    <div className="rounded-lg bg-sutil p-3 text-sm">
      <p>
        <strong>{total === 1 ? 'Se leyó 1 factura' : `Se leyeron ${total} facturas`}</strong>
        {total > 1 && partes.length > 0 && `: ${partes.join(', ')}.`}
      </p>
      {lote.ignorados.length > 0 && (
        <p className="text-tinta-suave">
          {lote.ignorados.length === 1 ? 'Se ignoró 1 archivo' : `Se ignoraron ${lote.ignorados.length} archivos`} que no
          son facturas (PDF u otros).
        </p>
      )}
    </div>
  )
}

function FilaFactura({
  fila,
  destino,
  marcada,
  onDestino,
  onMarcar,
}: {
  fila: FilaCompra
  destino: DestinoCompra | undefined
  marcada: boolean
  onDestino: (d: DestinoCompra) => void
  onMarcar: (si: boolean) => void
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
  const { plataforma, factura } = fila
  const sePuede = fila.estado === 'LISTA' || fila.estado === 'ELEGIR'
  const proveedor = plataforma.proveedor?.nombre ?? plataforma.crear_proveedor?.nombre ?? factura.emisor.nombre
  return (
    <li
      className={`space-y-3 rounded-xl border bg-superficie p-4 ${marcada ? 'border-acento/40 shadow-tarjeta' : 'border-borde'}`}
    >
      <Encabezado titulo={`Factura ${plataforma.numero} · ${proveedor}`} detalle={fila.archivo} estado={estado} />
      <DetalleCompra fila={fila} />
      {sePuede && destino && (
        <div className="space-y-3 rounded-lg bg-sutil p-3">
          {plataforma.crear_proveedor && (
            <p className="flex items-start gap-2 text-sm">
              <Icono nombre="info" className="mt-0.5 size-4 shrink-0 text-acento" />
              <span>
                Al registrar se crea el proveedor <strong>{plataforma.crear_proveedor.nombre}</strong> (NIT{' '}
                {plataforma.crear_proveedor.numero_documento}) con los datos de la factura.
              </span>
            </p>
          )}
          <ElegirDestino fila={fila} destino={destino} onDestino={onDestino} />
          <Casilla
            etiqueta={`Registrar ${plataforma.numero}`}
            checked={marcada}
            disabled={!destinoCompleto(destino)}
            onChange={(e) => onMarcar(e.target.checked)}
          />
        </div>
      )}
      <Mensajes fila={fila} />
    </li>
  )
}

function DetalleCompra({ fila }: { fila: Fila }) {
  const { factura: f, plataforma: p } = fila
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
      <dt className="text-tinta-suave">Qué es</dt>
      <dd>{p.concepto}</dd>
      <dt className="text-tinta-suave">Para</dt>
      <dd>{p.empresa ? NOMBRE_EMPRESA[p.empresa] : f.cliente.nombre}</dd>
      <dt className="text-tinta-suave">Emitida</dt>
      <dd>
        {formatoFecha(f.fecha_emision)} · vence {formatoFecha(p.vencimiento)}
      </dd>
      <dt className="text-tinta-suave">Antes de IVA</dt>
      <dd>{formatoPesos(f.subtotal)}</dd>
      <dt className="text-tinta-suave">IVA</dt>
      <dd>{formatoPesos(f.iva)}</dd>
      <dt className="text-tinta-suave">A pagar</dt>
      <dd>
        <strong>{formatoPesos(p.total)}</strong>
      </dd>
    </dl>
  )
}

/** Gasto de la empresa (con su categoría) o costo de un trabajo (con el trabajo y el concepto). */
function ElegirDestino({
  fila,
  destino,
  onDestino,
}: {
  fila: Fila
  destino: DestinoCompra
  onDestino: (d: DestinoCompra) => void
}) {
  const { data: categoriasEgreso } = useCategoriasEgreso()
  const { data: conceptos } = useCategorias()
  const numero = fila.plataforma.numero
  return (
    <>
      <CampoSelect
        etiqueta={`¿De qué es la factura ${numero}?`}
        value={destino.tipo}
        onChange={(e) =>
          onDestino(
            e.target.value === COSTO
              ? { tipo: COSTO, proyecto: null, categoria: fila.plataforma.categoria_costo_sugerida }
              : { tipo: EGRESO, categoria: fila.plataforma.categoria_sugerida },
          )
        }
        opciones={[
          { valor: EGRESO, etiqueta: 'Gasto de la empresa (queda por pagar en Egresos)' },
          { valor: COSTO, etiqueta: 'Costo de un trabajo (queda por pagar en Cartera)' },
        ]}
      />
      {destino.tipo === EGRESO ? (
        <CampoSelect
          etiqueta={`Categoría de la factura ${numero}`}
          opcionVacia="Elige la categoría…"
          value={destino.categoria === null ? '' : String(destino.categoria)}
          onChange={(e) => onDestino({ tipo: EGRESO, categoria: e.target.value ? Number(e.target.value) : null })}
          opciones={(categoriasEgreso ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          nota={
            fila.plataforma.categoria_sugerida !== null && destino.categoria === fila.plataforma.categoria_sugerida
              ? 'La misma de la última vez con este proveedor.'
              : undefined
          }
        />
      ) : (
        <>
          <SelectorTrabajo
            etiqueta={`Trabajo de la factura ${numero}`}
            valor={destino.proyecto}
            onCambio={(proyecto) => onDestino({ ...destino, proyecto })}
          />
          <CampoSelect
            etiqueta={`Concepto del costo de la factura ${numero}`}
            opcionVacia="Elige el concepto…"
            value={destino.categoria === null ? '' : String(destino.categoria)}
            onChange={(e) => onDestino({ ...destino, categoria: e.target.value ? Number(e.target.value) : null })}
            opciones={(conceptos ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          />
        </>
      )}
    </>
  )
}

function SelectorTrabajo({
  etiqueta,
  valor,
  onCambio,
}: {
  etiqueta: string
  valor: number | null
  onCambio: (proyecto: number | null) => void
}) {
  const [texto, setTexto] = useState('')
  const [nombre, setNombre] = useState('')
  const q = useDebounce(texto.trim())
  const { data, isFetching } = useProyectos({ q })
  const opciones = (data?.results ?? [])
    .filter((p) => p.estado !== 'CANCELADO')
    .map((p) => ({
      valor: p.id,
      etiqueta: `${p.cliente_nombre} · ${p.descripcion || p.referencia}`,
      detalle: p.fecha_inicio ? formatoFecha(p.fecha_inicio) : undefined,
    }))
  return (
    <SelectorBuscable
      etiqueta={etiqueta}
      obligatorio
      opciones={opciones}
      valor={valor}
      etiquetaValor={nombre}
      cargando={isFetching}
      placeholder="Busca por cliente, trabajo o mes"
      onBuscar={setTexto}
      onCambio={(v, opcion) => {
        setNombre(opcion?.etiqueta ?? '')
        onCambio(v === null ? null : Number(v))
      }}
    />
  )
}

function Mensajes({ fila }: { fila: Fila }) {
  const { validacion } = fila.factura
  return (
    <div className="space-y-2">
      {validacion.validada && fila.bloqueos.length === 0 && <Aviso tono="exito">La DIAN validó esta factura.</Aviso>}
      {fila.bloqueos.map((b) => (
        <Aviso key={b} tono="peligro">
          {b}
        </Aviso>
      ))}
      {fila.avisos.map((a) => (
        <Aviso key={a} tono="alerta">
          {a}
        </Aviso>
      ))}
    </div>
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

function Resultados({ resultados }: { resultados: ResultadoCompra[] }) {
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
