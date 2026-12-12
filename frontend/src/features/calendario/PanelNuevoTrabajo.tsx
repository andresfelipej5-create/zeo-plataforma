import { useState, type ReactNode } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoTexto } from '../../components/CampoTexto'
import { PanelLateral } from '../../components/PanelLateral'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { formatoFecha } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { SelectorCliente } from '../cotizaciones/SelectorCliente'
import { useEmpresa, type CodigoEmpresa } from '../empresa/EmpresaContext'
import { useAgendar, useGuardarProyecto, useProyectos } from '../proyectos/api'
import { textoMes } from '../proyectos/types'
import { CamposDias } from './CamposDias'
import { contarDias, cuerpoDias, diasVacios, type Dias } from './dias'

export interface ProyectoElegido {
  id: number
  etiqueta: string
}

interface Props {
  /** Día tocado en el calendario ('AAAA-MM-DD'). */
  fecha: string
  /** Si se abre desde un trabajo ("agendar más días"), ya viene elegido. */
  proyecto?: ProyectoElegido | null
  onCerrar: () => void
  /** Mensaje para mostrar en el calendario al terminar. */
  onListo: (mensaje: string) => void
}

const EMPRESAS: { valor: CodigoEmpresa; titulo: string; detalle: string }[] = [
  { valor: 'ZEO', titulo: 'ZËO', detalle: 'La empresa (con IVA)' },
  { valor: 'JB', titulo: 'JB', detalle: 'Johan como persona natural' },
]

/**
 * Agendar desde el calendario: un trabajo nuevo (con o sin cotización: aquí se crea sin ella) o más días
 * de un proyecto que ya existe. Todo en un panel, sin salir del calendario.
 */
export function PanelNuevoTrabajo({ fecha, proyecto, onCerrar, onListo }: Props) {
  const puedeCrear = usePermiso('proyectos.add_proyecto')
  const [modo, setModo] = useState<'nuevo' | 'existente'>(proyecto || !puedeCrear ? 'existente' : 'nuevo')

  return (
    <PanelLateral
      abierto
      titulo="Agendar un trabajo"
      subtitulo={`Empieza el ${formatoFecha(fecha)}. Puedes cambiar los días abajo.`}
      onCerrar={onCerrar}
    >
      {!proyecto && puedeCrear && (
        <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-fondo p-1" role="group" aria-label="¿Qué va a agendar?">
          {(
            [
              ['nuevo', 'Un trabajo nuevo'],
              ['existente', 'Un proyecto que ya existe'],
            ] as const
          ).map(([valor, texto]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={modo === valor}
              onClick={() => setModo(valor)}
              className={`min-h-11 rounded-lg px-3 text-sm font-medium transition-colors ${
                modo === valor ? 'bg-superficie shadow-sm' : 'text-tinta-suave hover:text-tinta'
              }`}
            >
              {texto}
            </button>
          ))}
        </div>
      )}
      {modo === 'nuevo' ? (
        <TrabajoNuevo fecha={fecha} onListo={onListo} />
      ) : (
        <DiasDeProyecto fecha={fecha} proyecto={proyecto ?? null} onListo={onListo} />
      )}
    </PanelLateral>
  )
}

export function Paso({ numero, titulo, children }: { numero: number; titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-lg font-semibold">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-acento-suave text-sm font-semibold text-acento tabular-nums">
          {numero}
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  )
}

/** Trabajo sin cotización: quién, qué, qué días y (si lo sabe) cuánto vale. Se crea y se agenda de una vez. */
function TrabajoNuevo({ fecha, onListo }: { fecha: string; onListo: (m: string) => void }) {
  const { empresa: filtro } = useEmpresa()
  const guardar = useGuardarProyecto()
  const [empresa, setEmpresa] = useState<CodigoEmpresa>(filtro === 'JB' ? 'JB' : 'ZEO')
  const [cliente, setCliente] = useState<{ id: number | null; nombre: string }>({ id: null, nombre: '' })
  const [descripcion, setDescripcion] = useState('')
  const [referencia, setReferencia] = useState('')
  const [valor, setValor] = useState('')
  const [dias, setDias] = useState<Dias>(diasVacios(fecha))
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })

  const falta = !cliente.id ? 'Elige o escribe el cliente.' : !contarDias(dias.desde, dias.hasta) ? 'Revisa los días.' : null

  async function enviar() {
    setErrores({ campos: {}, general: null })
    try {
      await guardar.mutateAsync({
        cuerpo: {
          empresa,
          cliente: cliente.id,
          descripcion,
          referencia,
          ...(valor ? { valor_neto: valor } : {}),
          agendar: cuerpoDias(dias),
        },
      })
      const n = contarDias(dias.desde, dias.hasta)
      onListo(`Listo: ${cliente.nombre} quedó agendado (${n === 1 ? '1 día' : `${n} días`}). También se creó su proyecto.`)
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  const errorDias = Object.fromEntries(
    Object.entries(errores.campos)
      .filter(([k]) => k.startsWith('agendar.'))
      .map(([k, v]) => [k.slice('agendar.'.length), v]),
  )

  return (
    <div className="space-y-6">
      <p className="text-tinta-suave">
        Para trabajos que <strong>no necesitan cotización</strong>. Si el trabajo viene de una cotización, el proyecto se
        crea solo al aprobarla: elige «Un proyecto que ya existe».
      </p>
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}

      <Paso numero={1} titulo="¿Para quién es?">
        <SelectorCliente
          valor={cliente.id}
          etiquetaValor={cliente.nombre}
          error={errores.campos.cliente}
          onCambio={(id, nombre) => setCliente({ id, nombre })}
        />
        <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Empresa que hace el trabajo">
          {EMPRESAS.map((e) => (
            <button
              key={e.valor}
              type="button"
              role="radio"
              aria-checked={empresa === e.valor}
              onClick={() => setEmpresa(e.valor)}
              className={`rounded-xl border-2 p-3 text-left transition-colors ${
                empresa === e.valor ? 'border-marca bg-marca/5' : 'border-borde hover:bg-sutil'
              }`}
            >
              <span className="block font-semibold">{e.titulo}</span>
              <span className="text-sm text-tinta-suave">{e.detalle}</span>
            </button>
          ))}
        </div>
      </Paso>

      <Paso numero={2} titulo="¿Qué trabajo es?">
        <CampoTexto
          etiqueta="Trabajo"
          placeholder="Ej.: fotos de evento, video corporativo"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          error={errores.campos.descripcion}
        />
        <CampoTexto
          etiqueta="Marca o referencia"
          placeholder="Opcional"
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          error={errores.campos.referencia}
        />
      </Paso>

      <Paso numero={3} titulo="¿Qué días?">
        <CamposDias valor={dias} onCambio={setDias} errores={errorDias} />
      </Paso>

      <Paso numero={4} titulo="¿Cuánto vale? (si ya lo sabes)">
        <CampoDinero
          etiqueta="Valor antes de IVA (COP)"
          valor={valor}
          onCambio={setValor}
          error={errores.campos.valor_neto}
          ayuda="Si aún no lo sabes, déjalo vacío: lo puedes poner después en el proyecto."
        />
      </Paso>

      <div className="space-y-2 border-t border-borde pt-4">
        {falta && <p className="text-sm text-alerta">{falta}</p>}
        <Boton className="w-full" onClick={() => void enviar()} disabled={Boolean(falta)} cargando={guardar.isPending}>
          Agendar trabajo
        </Boton>
      </div>
    </div>
  )
}

/** Más días para un proyecto que ya existe (p. ej. uno que nació de una cotización aprobada). */
function DiasDeProyecto({
  fecha,
  proyecto,
  onListo,
}: {
  fecha: string
  proyecto: ProyectoElegido | null
  onListo: (m: string) => void
}) {
  const agendar = useAgendar()
  const [elegido, setElegido] = useState<ProyectoElegido | null>(proyecto)
  const [texto, setTexto] = useState('')
  const q = useDebounce(texto.trim())
  const { data, isFetching } = useProyectos({ q, estado: 'PROGRAMADO' })
  const [dias, setDias] = useState<Dias>(diasVacios(fecha))
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })

  async function enviar() {
    if (!elegido) return
    setErrores({ campos: {}, general: null })
    try {
      const { agendados } = await agendar.mutateAsync({ proyecto: elegido.id, datos: cuerpoDias(dias) })
      onListo(
        agendados === 0
          ? `${elegido.etiqueta} ya estaba agendado esos días.`
          : `Listo: ${agendados === 1 ? '1 día agendado' : `${agendados} días agendados`} para ${elegido.etiqueta}.`,
      )
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  return (
    <div className="space-y-6">
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <Paso numero={1} titulo="¿Cuál proyecto?">
        {proyecto ? (
          <p className="rounded-lg bg-fondo px-3 py-2 font-medium">{proyecto.etiqueta}</p>
        ) : (
          <SelectorBuscable
            etiqueta="Proyecto"
            obligatorio
            placeholder="Escribe el cliente, la marca o el mes"
            opciones={(data?.results ?? []).map((p) => ({
              valor: p.id,
              etiqueta: [p.cliente_nombre, p.referencia].filter(Boolean).join(' · '),
              detalle: [p.descripcion, textoMes(p.anio, p.mes), p.cotizacion_numero || 'Sin cotización']
                .filter(Boolean)
                .join(' · '),
            }))}
            valor={elegido?.id ?? null}
            etiquetaValor={elegido?.etiqueta}
            cargando={isFetching}
            onBuscar={setTexto}
            onCambio={(v, opcion) => setElegido(v === null ? null : { id: Number(v), etiqueta: opcion?.etiqueta ?? '' })}
          />
        )}
      </Paso>
      <Paso numero={2} titulo="¿Qué días?">
        <CamposDias valor={dias} onCambio={setDias} errores={errores.campos} />
      </Paso>
      <div className="space-y-2 border-t border-borde pt-4">
        {!elegido && <p className="text-sm text-alerta">Elige el proyecto.</p>}
        <Boton
          className="w-full"
          onClick={() => void enviar()}
          disabled={!elegido || !contarDias(dias.desde, dias.hasta)}
          cargando={agendar.isPending}
          textoCargando="Agendando…"
        >
          Agendar días
        </Boton>
      </div>
    </div>
  )
}
