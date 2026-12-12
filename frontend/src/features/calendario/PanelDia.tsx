import { useState } from 'react'
import { Link } from 'react-router'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { EnlaceIr } from '../../components/EnlaceIr'
import { CargandoAccesible, Esqueleto } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { PanelLateral } from '../../components/PanelLateral'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useCambiarDia, useGuardarProyecto, useProyecto } from '../proyectos/api'
import { ESTADOS_PROYECTO, type DiaAgendado, type Proyecto } from '../proyectos/types'
import { avisoFestivos } from './dias'
import type { ProyectoElegido } from './PanelNuevoTrabajo'

interface Props {
  dia: DiaAgendado
  onCerrar: () => void
  onListo: (mensaje: string) => void
  /** Abre el panel de agendar con este proyecto ya elegido. */
  onAgendarMas: (proyecto: ProyectoElegido) => void
}

const hhmm = (h: string | null) => (h ? h.slice(0, 5) : '')

/** Un trabajo del calendario: ver el proyecto, cambiar sus datos básicos, mover o quitar el día. */
export function PanelDia({ dia, onCerrar, onListo, onAgendarMas }: Props) {
  const { data: proyecto } = useProyecto(dia.proyecto)
  const puedeEditarDia = usePermiso('proyectos.change_programacion')
  const puedeEditarProyecto = usePermiso('proyectos.change_proyecto')
  const puedeAgendar = usePermiso('proyectos.add_programacion')
  const nombre = [dia.proyecto_cliente, dia.proyecto_referencia].filter(Boolean).join(' · ')

  return (
    <PanelLateral abierto titulo={nombre} subtitulo={`Agendado el ${formatoFecha(dia.fecha)}`} onCerrar={onCerrar}>
      <div className="space-y-6">
        <EsteDia dia={dia} puedeEditar={puedeEditarDia} onListo={onListo} />
        {proyecto ? (
          <DatosTrabajo
            key={proyecto.actualizado_en}
            proyecto={proyecto}
            puedeEditar={puedeEditarProyecto}
            onListo={onListo}
          />
        ) : (
          <div className="space-y-3 rounded-xl border border-borde p-4" aria-busy="true">
            <CargandoAccesible texto="Cargando el proyecto…" />
            <Esqueleto className="h-5 w-1/3" />
            <Esqueleto className="h-11 w-full" />
            <Esqueleto className="h-11 w-full" />
          </div>
        )}
        <div className="flex flex-wrap gap-3 border-t border-borde pt-4">
          {puedeAgendar && (
            <Boton variante="secundario" onClick={() => onAgendarMas({ id: dia.proyecto, etiqueta: nombre })}>
              Agendar más días
            </Boton>
          )}
          <EnlaceIr a={`/proyectos/${dia.proyecto}`} className="min-h-11 px-3">
            Abrir el proyecto completo
          </EnlaceIr>
        </div>
      </div>
    </PanelLateral>
  )
}

/** Fecha, horas y qué se hace este día. Mover el día = cambiar la fecha. */
function EsteDia({ dia, puedeEditar, onListo }: { dia: DiaAgendado; puedeEditar: boolean; onListo: (m: string) => void }) {
  const cambiar = useCambiarDia()
  const [fecha, setFecha] = useState(dia.fecha)
  const [inicio, setInicio] = useState(hhmm(dia.hora_inicio))
  const [fin, setFin] = useState(hhmm(dia.hora_fin))
  const [descripcion, setDescripcion] = useState(dia.descripcion)
  const [lugar, setLugar] = useState(dia.lugar ?? '')
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const [quitando, setQuitando] = useState(false)
  const hayCambios =
    fecha !== dia.fecha ||
    inicio !== hhmm(dia.hora_inicio) ||
    fin !== hhmm(dia.hora_fin) ||
    descripcion !== dia.descripcion ||
    lugar !== (dia.lugar ?? '')
  const festivo = avisoFestivos(fecha, fecha)

  async function guardar() {
    setErrores({ campos: {}, general: null })
    try {
      await cambiar.mutateAsync({
        id: dia.id,
        datos: { fecha, hora_inicio: inicio || null, hora_fin: fin || null, descripcion, lugar: lugar.trim() },
      })
      onListo(fecha !== dia.fecha ? `Listo: el trabajo pasó al ${formatoFecha(fecha)}.` : 'Listo: cambios guardados.')
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  async function quitar() {
    try {
      await cambiar.mutateAsync({ id: dia.id, datos: { activo: false } })
      onListo(`Se quitó el ${formatoFecha(dia.fecha)} del calendario. El proyecto sigue guardado.`)
    } catch (e) {
      setErrores(erroresDeApi(e))
      setQuitando(false)
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-borde p-4" aria-label="Este día">
      <h3 className="text-lg font-semibold">Este día</h3>
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <fieldset disabled={!puedeEditar} className="space-y-4">
        <CampoFecha
          etiqueta="Fecha"
          valor={fecha}
          onCambio={setFecha}
          error={errores.campos.fecha}
          ayuda="Para mover el trabajo a otro día, cambia la fecha."
        />
        <div className="grid grid-cols-2 gap-4">
          <CampoTexto
            etiqueta="Hora de inicio"
            type="time"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
            error={errores.campos.hora_inicio}
          />
          <CampoTexto
            etiqueta="Hora de salida"
            type="time"
            value={fin}
            onChange={(e) => setFin(e.target.value)}
            error={errores.campos.hora_fin}
          />
        </div>
        <CampoTexto
          etiqueta="¿Qué se hace este día?"
          placeholder="Ej.: rodaje"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          error={errores.campos.descripcion}
        />
        <CampoTexto
          etiqueta="Lugar"
          placeholder="Ej.: estudio, dirección o ciudad"
          maxLength={150}
          value={lugar}
          onChange={(e) => setLugar(e.target.value)}
          error={errores.campos.lugar}
        />
      </fieldset>
      {festivo && <Aviso tono="alerta">{festivo}</Aviso>}
      {puedeEditar && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Boton onClick={() => void guardar()} disabled={!hayCambios} cargando={cambiar.isPending}>
            Guardar este día
          </Boton>
          <Boton variante="enlace" className="text-peligro" onClick={() => setQuitando(true)}>
            Quitar del calendario
          </Boton>
        </div>
      )}
      <Dialogo
        abierto={quitando}
        titulo="¿Quitar este día del calendario?"
        textoConfirmar="Sí, quitarlo"
        peligro
        cargando={cambiar.isPending}
        onCancelar={() => setQuitando(false)}
        onConfirmar={() => void quitar()}
      >
        El {formatoFecha(dia.fecha)} deja de aparecer en el calendario. El proyecto y sus otros días siguen igual.
      </Dialogo>
    </section>
  )
}

/** Datos básicos del trabajo. El valor solo se cambia aquí si no viene de cotización ni tiene desglose. */
function DatosTrabajo({
  proyecto,
  puedeEditar,
  onListo,
}: {
  proyecto: Proyecto
  puedeEditar: boolean
  onListo: (m: string) => void
}) {
  const guardar = useGuardarProyecto()
  const [descripcion, setDescripcion] = useState(proyecto.descripcion)
  const [referencia, setReferencia] = useState(proyecto.referencia)
  const [notas, setNotas] = useState(proyecto.notas)
  const valorEditable = !proyecto.cotizacion && proyecto.desglose.length === 0
  const [valor, setValor] = useState(proyecto.valor_neto)
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const estado = ESTADOS_PROYECTO[proyecto.estado]

  async function enviar() {
    setErrores({ campos: {}, general: null })
    try {
      await guardar.mutateAsync({
        id: proyecto.id,
        cuerpo: { descripcion, referencia, notas, ...(valorEditable ? { valor_neto: valor || '0' } : {}) },
      })
      onListo('Listo: datos del trabajo guardados.')
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-borde p-4" aria-label="El trabajo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">El trabajo</h3>
        <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
      </div>
      <p className="text-sm text-tinta-suave">
        {proyecto.empresa === 'ZEO' ? 'ZËO' : 'JB'} ·{' '}
        {proyecto.cotizacion ? (
          <>
            de la cotización{' '}
            <Link to={`/cotizaciones/${proyecto.cotizacion}`} className="text-acento hover:underline">
              N.º {proyecto.cotizacion_numero}
            </Link>
          </>
        ) : (
          'sin cotización'
        )}{' '}
        · {proyecto.programacion.length === 1 ? '1 día agendado' : `${proyecto.programacion.length} días agendados`}
      </p>
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <fieldset disabled={!puedeEditar} className="space-y-4">
        <CampoTexto
          etiqueta="Trabajo"
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          error={errores.campos.descripcion}
        />
        <CampoTexto
          etiqueta="Marca o referencia"
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          error={errores.campos.referencia}
        />
        {valorEditable ? (
          <CampoDinero
            etiqueta="Valor antes de IVA (COP)"
            valor={valor}
            onCambio={setValor}
            error={errores.campos.valor_neto}
          />
        ) : (
          <p>
            <span className="text-tinta-suave">Valor antes de IVA: </span>
            <strong className="tabular-nums">{formatoPesos(proyecto.valor_neto)}</strong>
            <span className="block text-sm text-tinta-suave">
              {proyecto.cotizacion
                ? 'Viene de la cotización: no se cambia aquí.'
                : 'Está repartido por concepto: cámbialo en el proyecto completo.'}
            </span>
          </p>
        )}
        <AreaTexto etiqueta="Notas" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} />
      </fieldset>
      {puedeEditar && (
        <Boton variante="secundario" onClick={() => void enviar()} cargando={guardar.isPending}>
          Guardar datos del trabajo
        </Boton>
      )}
    </section>
  )
}
