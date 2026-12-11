import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { EnlaceIr } from '../../components/EnlaceIr'
import { notificar } from '../../components/notificar'
import { EstadoVacio } from '../../components/EstadoVacio'
import { formatoFecha } from '../../lib/formato'
import { useAgendar, useCambiarDia } from './api'
import type { DiaAgendado, Proyecto } from './types'

interface Props {
  proyecto: Proyecto
  puedeAgendar: boolean
  puedeQuitar: boolean
}

const hora = (h: string | null) => (h ? h.slice(0, 5) : '')

/** Días agendados del proyecto: agendar del día X al día Y, y quitar un día (no se borra). */
export function ProgramacionProyecto({ proyecto, puedeAgendar, puedeQuitar }: Props) {
  const agendar = useAgendar()
  const cambiarDia = useCambiarDia()
  const [desde, setDesde] = useState(proyecto.fecha_inicio ?? '')
  const [hasta, setHasta] = useState(proyecto.fecha_fin ?? proyecto.fecha_inicio ?? '')
  const [descripcion, setDescripcion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [quitando, setQuitando] = useState<DiaAgendado | null>(null)

  async function enviar() {
    setError(null)
    try {
      const { agendados } = await agendar.mutateAsync({
        proyecto: proyecto.id,
        datos: { desde, hasta: hasta || desde, descripcion },
      })
      notificar(
        agendados === 0
          ? 'Esos días ya estaban agendados.'
          : `${agendados} ${agendados === 1 ? 'día agendado' : 'días agendados'}. Ya se ven en el calendario.`,
        { tono: agendados === 0 ? 'neutro' : 'exito' },
      )
      setDescripcion('')
    } catch (e) {
      const errores = erroresDeApi(e)
      setError(Object.values(errores.campos)[0] ?? errores.general ?? 'No se pudo agendar.')
    }
  }

  async function quitar() {
    if (!quitando) return
    try {
      await cambiarDia.mutateAsync({ id: quitando.id, datos: { activo: false } })
      notificar(`Se quitó el ${formatoFecha(quitando.fecha)} del calendario.`)
    } catch (e) {
      setError(erroresDeApi(e).general ?? 'No se pudo quitar.')
    } finally {
      setQuitando(null)
    }
  }

  const dias = proyecto.programacion

  return (
    <section aria-label="Programación" className="space-y-4 rounded-xl border border-borde bg-superficie p-5 shadow-tarjeta">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Días agendados</h2>
        <EnlaceIr a={`/calendario?mes=${(dias[0]?.fecha ?? proyecto.fecha_inicio ?? '').slice(0, 7)}`}>
          Ver en el calendario
        </EnlaceIr>
      </div>

      {error && <Aviso tono="peligro">{error}</Aviso>}

      {dias.length === 0 ? (
        <EstadoVacio icono="calendario" titulo="Todavía no hay días agendados para este trabajo." />
      ) : (
        <ul className="divide-y divide-borde rounded-lg border border-borde">
          {dias.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <span>
                <strong className="font-medium">{formatoFecha(d.fecha)}</strong>
                {d.hora_inicio && (
                  <span className="text-tinta-suave">
                    {' '}
                    · {hora(d.hora_inicio)}
                    {d.hora_fin ? `–${hora(d.hora_fin)}` : ''}
                  </span>
                )}
                {d.descripcion && <span className="text-tinta-suave"> · {d.descripcion}</span>}
              </span>
              {puedeQuitar && (
                <Boton variante="enlace" className="text-peligro" onClick={() => setQuitando(d)}>
                  Quitar
                </Boton>
              )}
            </li>
          ))}
        </ul>
      )}

      {puedeAgendar && (
        <div className="rounded-lg border border-borde bg-sutil p-4">
          <div className="mb-3 flex items-center gap-1">
            <p className="font-medium">Agendar días</p>
            <Ayuda sobre="Agendar días">
              Se agenda un día por cada fecha, incluidos el primero y el último. Los días que ya estaban no se repiten.
            </Ayuda>
          </div>
          {/* Va en la columna angosta de la ficha: dos fechas lado a lado y lo demás debajo, a todo el ancho. */}
          <div className="grid grid-cols-2 gap-3">
            <CampoFecha etiqueta="Del" valor={desde} onCambio={setDesde} />
            <CampoFecha etiqueta="Al" valor={hasta} min={desde || undefined} onCambio={setHasta} />
            <div className="col-span-2">
              <CampoTexto
                etiqueta="¿Qué se hace? (opcional)"
                placeholder="Ej.: rodaje, montaje, entrega"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
              />
            </div>
            <Boton
              className="col-span-2"
              onClick={() => void enviar()}
              disabled={!desde}
              cargando={agendar.isPending}
              textoCargando="Agendando…"
            >
              Agendar
            </Boton>
          </div>
        </div>
      )}

      <Dialogo
        abierto={quitando !== null}
        titulo="¿Quitar este día del calendario?"
        textoConfirmar="Sí, quitarlo"
        peligro
        cargando={cambiarDia.isPending}
        onCancelar={() => setQuitando(null)}
        onConfirmar={() => void quitar()}
      >
        {quitando && `El ${formatoFecha(quitando.fecha)} dejará de aparecer en el calendario de este trabajo.`}
      </Dialogo>
    </section>
  )
}
