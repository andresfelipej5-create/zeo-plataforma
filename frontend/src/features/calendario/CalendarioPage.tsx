import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { notificar } from '../../components/notificar'
import { Icono } from '../../components/Icono'
import { formatoFecha } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { parametroEmpresa, useEmpresa } from '../empresa/EmpresaContext'
import { useCalendario } from '../proyectos/api'
import { textoMes, type DiaAgendado } from '../proyectos/types'
import { DIAS_SEMANA, isoFecha, leerMes, moverMes, semanasDelMes, textoClaveMes } from './mes'
import { PanelDia } from './PanelDia'
import { PanelNuevoTrabajo, type ProyectoElegido } from './PanelNuevoTrabajo'

/** Color por empresa, para distinguir de un vistazo los trabajos de ZËO y los de JB. */
const COLOR_EMPRESA = {
  ZEO: 'border-l-marca bg-marca/10',
  JB: 'border-l-acento bg-acento/10',
} as const

const titulo = (d: DiaAgendado) => [d.proyecto_cliente, d.proyecto_referencia].filter(Boolean).join(' · ')

function Entrada({ dia, onAbrir }: { dia: DiaAgendado; onAbrir: (d: DiaAgendado) => void }) {
  return (
    <button
      type="button"
      onClick={() => onAbrir(dia)}
      title={[titulo(dia), dia.proyecto_descripcion, dia.descripcion].filter(Boolean).join(' — ')}
      className={`block w-full truncate rounded border-l-4 px-1.5 py-0.5 text-left text-xs hover:underline ${COLOR_EMPRESA[dia.empresa_codigo]}`}
    >
      {dia.hora_inicio ? `${dia.hora_inicio.slice(0, 5)} ` : ''}
      {titulo(dia)}
    </button>
  )
}

type Panel = { tipo: 'nuevo'; fecha: string; proyecto?: ProyectoElegido } | { tipo: 'dia'; dia: DiaAgendado } | null

/**
 * Calendario: la base para programar **todos** los trabajos, tengan o no cotización (T-33).
 * Tocar un día → agendar un trabajo; tocar un trabajo → verlo, moverlo o cambiarlo. Sin salir de aquí.
 */
export function CalendarioPage() {
  const { empresa } = useEmpresa()
  const puedeAgendar = usePermiso('proyectos.add_programacion')
  const [parametros, setParametros] = useSearchParams()
  const { anio, mes } = leerMes(parametros.get('mes'))
  const semanas = semanasDelMes(anio, mes)
  const desde = semanas[0][0].fecha
  const hasta = semanas[semanas.length - 1][6].fecha
  const { data, isPending, isError } = useCalendario({ desde, hasta, ...parametroEmpresa(empresa) })
  const [hoy] = useState(() => isoFecha(new Date()))
  // `?nuevo=AAAA-MM-DD` (desde Inicio) abre directamente el panel de agendar.
  const [panel, setPanel] = useState<Panel>(() => {
    const nuevo = parametros.get('nuevo')
    return nuevo && /^\d{4}-\d{2}-\d{2}$/.test(nuevo) ? { tipo: 'nuevo', fecha: nuevo } : null
  })
  const irA = (clave: string) => setParametros({ mes: clave }, { replace: true })

  const porFecha = new Map<string, DiaAgendado[]>()
  for (const dia of data ?? []) porFecha.set(dia.fecha, [...(porFecha.get(dia.fecha) ?? []), dia])
  const delMes = (data ?? []).filter((d) => d.fecha.startsWith(textoClaveMes(anio, mes)))
  const fechaParaNuevo = hoy.startsWith(textoClaveMes(anio, mes)) ? hoy : `${textoClaveMes(anio, mes)}-01`

  function listo(mensaje: string) {
    setPanel(null)
    notificar(mensaje)
  }
  const abrirNuevo = (fecha: string) => {
    setPanel({ tipo: 'nuevo', fecha })
  }
  const abrirDia = (dia: DiaAgendado) => {
    setPanel({ tipo: 'dia', dia })
  }

  return (
    <>
      <EncabezadoPagina
        titulo="Calendario"
        descripcion="Aquí se programan todos los trabajos, tengan o no cotización. Toque un día para agendar, o un trabajo para verlo, moverlo o cambiarlo."
        acciones={
          puedeAgendar && (
            <Boton onClick={() => abrirNuevo(fechaParaNuevo)}>
              <Icono nombre="mas" className="size-4" />
              Agendar un trabajo
            </Boton>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Boton
          variante="secundario"
          className="w-11 px-0"
          onClick={() => irA(moverMes(anio, mes, -1))}
          aria-label="Mes anterior"
          title="Mes anterior"
        >
          <Icono nombre="flecha-izquierda" className="size-5" />
        </Boton>
        <h2 className="min-w-48 text-center text-xl font-semibold" aria-live="polite">
          {textoMes(anio, mes)}
        </h2>
        <Boton
          variante="secundario"
          className="w-11 px-0"
          onClick={() => irA(moverMes(anio, mes, 1))}
          aria-label="Mes siguiente"
          title="Mes siguiente"
        >
          <Icono nombre="flecha-derecha" className="size-5" />
        </Boton>
        <Boton variante="enlace" onClick={() => setParametros({}, { replace: true })}>
          Hoy
        </Boton>
        <span className="ml-auto flex gap-3 text-sm text-tinta-suave">
          <span className="flex items-center gap-1">
            <span className="size-3 rounded-sm bg-marca" aria-hidden="true" /> ZËO
          </span>
          <span className="flex items-center gap-1">
            <span className="size-3 rounded-sm bg-acento" aria-hidden="true" /> JB
          </span>
        </span>
      </div>

      {isError && <Aviso tono="peligro">No se pudo cargar el calendario. Recargue la página.</Aviso>}

      {/* Cuadrícula del mes (pantallas medianas y grandes). */}
      <div
        className={`hidden overflow-hidden rounded-xl border border-borde bg-superficie md:block ${isPending ? 'opacity-60' : ''}`}
      >
        <div className="grid grid-cols-7 border-b border-borde bg-fondo text-center text-sm font-medium text-tinta-suave">
          {DIAS_SEMANA.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        {semanas.map((semana) => (
          <div key={semana[0].fecha} className="grid grid-cols-7 border-b border-borde last:border-b-0">
            {semana.map((celda) => (
              <div
                key={celda.fecha}
                className={`group min-h-28 space-y-1 border-r border-borde p-1.5 last:border-r-0 ${celda.delMes ? '' : 'bg-fondo/60'}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex size-7 items-center justify-center rounded-full text-sm ${
                      celda.fecha === hoy
                        ? 'bg-acento font-semibold text-sobre-color'
                        : celda.delMes
                          ? 'text-tinta'
                          : 'text-tinta-suave/60'
                    }`}
                    aria-current={celda.fecha === hoy ? 'date' : undefined}
                  >
                    {celda.dia}
                  </span>
                  {puedeAgendar && (
                    <button
                      type="button"
                      onClick={() => abrirNuevo(celda.fecha)}
                      aria-label={`Agendar un trabajo el ${formatoFecha(celda.fecha)}`}
                      title="Agendar un trabajo este día"
                      className="flex size-7 items-center justify-center rounded-full text-tinta-suave opacity-0 transition-opacity group-hover:opacity-100 hover:bg-sutil hover:text-tinta focus-visible:opacity-100"
                    >
                      <Icono nombre="mas" className="size-4" />
                    </button>
                  )}
                </div>
                {(porFecha.get(celda.fecha) ?? []).map((dia) => (
                  <Entrada key={dia.id} dia={dia} onAbrir={abrirDia} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* Lista del mes (celulares). */}
      <div className="md:hidden">
        {delMes.length === 0 ? (
          <p className="text-tinta-suave">No hay días agendados en {textoMes(anio, mes).toLowerCase()}.</p>
        ) : (
          <ul className="divide-y divide-borde rounded-xl border border-borde bg-superficie">
            {delMes.map((dia) => (
              <li key={dia.id} className="px-4 py-3">
                <p className="text-sm text-tinta-suave">{formatoFecha(dia.fecha)}</p>
                <Entrada dia={dia} onAbrir={abrirDia} />
              </li>
            ))}
          </ul>
        )}
      </div>

      {!isPending && delMes.length === 0 && (
        <p className="mt-4 hidden text-tinta-suave md:block">
          No hay días agendados en {textoMes(anio, mes).toLowerCase()}. Toque «Agendar un trabajo» o el «+» de cualquier
          día.
        </p>
      )}

      {panel?.tipo === 'nuevo' && (
        <PanelNuevoTrabajo
          key={`${panel.fecha}-${panel.proyecto?.id ?? ''}`}
          fecha={panel.fecha}
          proyecto={panel.proyecto}
          onCerrar={() => setPanel(null)}
          onListo={listo}
        />
      )}
      {panel?.tipo === 'dia' && (
        <PanelDia
          key={`${panel.dia.id}-${panel.dia.fecha}`}
          dia={panel.dia}
          onCerrar={() => setPanel(null)}
          onListo={listo}
          onAgendarMas={(proyecto) => setPanel({ tipo: 'nuevo', fecha: panel.dia.fecha, proyecto })}
        />
      )}
    </>
  )
}
