import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Icono } from '../../components/Icono'
import { notificar } from '../../components/notificar'
import { festivosEntre } from '../../lib/festivos'
import { formatoFecha } from '../../lib/formato'
import { useMedia } from '../../lib/useMedia'
import { usePermiso } from '../auth/AuthContext'
import { parametroEmpresa, useEmpresa } from '../empresa/EmpresaContext'
import { useCalendario } from '../proyectos/api'
import { textoMes, type DiaAgendado } from '../proyectos/types'
import {
  DIAS_SEMANA,
  diasDeLaSemana,
  indiceSemana,
  isoFecha,
  leerFecha,
  leerMes,
  moverMes,
  semanasDelMes,
  sumarDias,
  textoClaveMes,
  textoDia,
  textoSemana,
} from './mes'
import { PanelDia } from './PanelDia'
import { PanelNuevoTrabajo, type ProyectoElegido } from './PanelNuevoTrabajo'
import { LeyendaCalendario, TrabajoCalendario } from './TrabajoCalendario'

type Vista = 'mes' | 'semana' | 'dia'
const VISTAS: { valor: Vista; texto: string }[] = [
  { valor: 'mes', texto: 'Mes' },
  { valor: 'semana', texto: 'Semana' },
  { valor: 'dia', texto: 'Día' },
]

type Panel = { tipo: 'nuevo'; fecha: string; proyecto?: ProyectoElegido } | { tipo: 'dia'; dia: DiaAgendado } | null

/** Número del día; en negro si es hoy y en violeta si es festivo. */
function NumeroDia({ fecha, hoy, festivo, tenue = false }: { fecha: string; hoy: string; festivo?: string; tenue?: boolean }) {
  return (
    <span
      className={`flex size-7 items-center justify-center rounded-full text-sm tabular-nums ${
        fecha === hoy
          ? 'bg-marca font-semibold text-sobre-marca'
          : festivo
            ? 'font-semibold text-festivo'
            : tenue
              ? 'text-tinta-suave/60'
              : 'text-tinta'
      }`}
      aria-current={fecha === hoy ? 'date' : undefined}
    >
      {Number(fecha.slice(8, 10))}
    </span>
  )
}

/**
 * Calendario: la base para programar **todos** los trabajos, tengan o no cotización (T-33).
 * Vistas de mes, semana y día (T-62), con el color del estado de cada trabajo y los festivos de Colombia.
 * Tocar un día → agendar; tocar un trabajo → verlo, moverlo o cambiarlo. Sin salir de aquí.
 * La vista y la fecha van en la dirección (`?vista=semana&fecha=2026-09-15`; `?mes=2026-09` sigue sirviendo).
 */
export function CalendarioPage() {
  const { empresa } = useEmpresa()
  const puedeAgendar = usePermiso('proyectos.add_programacion')
  // Por debajo de 1024 px (celular y tableta vertical) la cuadrícula de 7 columnas no deja leer los trabajos: lista.
  const angosta = useMedia('(max-width: 1023px)')
  const [parametros, setParametros] = useSearchParams()
  const [hoy] = useState(() => isoFecha(new Date()))

  const pedida = parametros.get('vista')
  const vista: Vista = pedida === 'mes' || pedida === 'semana' || pedida === 'dia' ? pedida : angosta ? 'dia' : 'mes'
  const fecha = (() => {
    const directa = leerFecha(parametros.get('fecha'))
    if (directa) return directa
    if (parametros.get('mes')) {
      const { anio, mes } = leerMes(parametros.get('mes'))
      const clave = textoClaveMes(anio, mes)
      return hoy.startsWith(clave) ? hoy : `${clave}-01`
    }
    return hoy
  })()
  const anio = Number(fecha.slice(0, 4))
  const mes = Number(fecha.slice(5, 7))
  const semanas = semanasDelMes(anio, mes)
  const semana = diasDeLaSemana(fecha)
  // El día también trae su semana: así la tira de días del celular sabe qué días tienen trabajos.
  const [desde, hasta] =
    vista === 'mes' ? [semanas[0][0].fecha, semanas[semanas.length - 1][6].fecha] : [semana[0], semana[6]]

  const { data, isPending, isError, error: errorCarga, refetch } = useCalendario({ desde, hasta, ...parametroEmpresa(empresa) })
  const festivos = festivosEntre(desde, hasta)
  const porFecha = new Map<string, DiaAgendado[]>()
  for (const dia of data ?? []) porFecha.set(dia.fecha, [...(porFecha.get(dia.fecha) ?? []), dia])

  // `?nuevo=AAAA-MM-DD` (desde Inicio) abre directamente el panel de agendar.
  const [panel, setPanel] = useState<Panel>(() => {
    const nuevo = leerFecha(parametros.get('nuevo'))
    return nuevo ? { tipo: 'nuevo', fecha: nuevo } : null
  })

  const ir = (nuevaFecha: string, nuevaVista: Vista = vista) =>
    setParametros({ vista: nuevaVista, fecha: nuevaFecha }, { replace: true })
  const mover = (pasos: number) =>
    ir(vista === 'mes' ? `${moverMes(anio, mes, pasos)}-01` : sumarDias(fecha, vista === 'semana' ? 7 * pasos : pasos))
  const titulo = vista === 'mes' ? textoMes(anio, mes) : vista === 'semana' ? textoSemana(fecha) : textoDia(fecha)
  const unidad = vista === 'mes' ? 'Mes' : vista === 'semana' ? 'Semana' : 'Día'

  function listo(mensaje: string) {
    setPanel(null)
    notificar(mensaje)
  }
  const abrirNuevo = (f: string) => setPanel({ tipo: 'nuevo', fecha: f })
  const abrirDia = (dia: DiaAgendado) => setPanel({ tipo: 'dia', dia })
  const botonAgendarDia = (f: string) =>
    puedeAgendar && (
      <button
        type="button"
        onClick={() => abrirNuevo(f)}
        aria-label={`Agendar un trabajo el ${formatoFecha(f)}`}
        title="Agendar un trabajo este día"
        className="area-tactil flex size-7 shrink-0 items-center justify-center rounded-full text-tinta-suave opacity-0 transition-opacity group-hover:opacity-100 hover:bg-sutil hover:text-tinta focus-visible:opacity-100 pointer-coarse:size-9 pointer-coarse:opacity-100"
      >
        <Icono nombre="mas" className="size-4" />
      </button>
    )

  const delPeriodo = (data ?? []).filter((d) =>
    vista === 'mes' ? d.fecha.startsWith(textoClaveMes(anio, mes)) : vista === 'semana' ? true : d.fecha === fecha,
  )
  const delDia = porFecha.get(fecha) ?? []

  return (
    <>
      <EncabezadoPagina
        titulo="Calendario"
        descripcion="Aquí se programan todos los trabajos, tengan o no cotización. Toca un día para agendar, o un trabajo para verlo, moverlo o cambiarlo. Los festivos de Colombia salen marcados."
        acciones={
          puedeAgendar && (
            <Boton onClick={() => abrirNuevo(fecha)}>
              <Icono nombre="mas" className="size-4" />
              Agendar un trabajo
            </Boton>
          )
        }
      />

      {/* Celular y tableta: el periodo arriba en su propia línea y debajo los controles (nada se aprieta ni se corta).
          Escritorio: flechas, periodo y vistas en una sola fila. */}
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2
          className="basis-full text-xl font-semibold first-letter:uppercase sm:text-2xl xl:order-2 xl:min-w-0 xl:flex-1 xl:basis-auto"
          aria-live="polite"
        >
          {titulo}
        </h2>
        <div className="flex items-center gap-2 xl:order-1">
          <Boton
            variante="secundario"
            className="w-11 px-0"
            onClick={() => mover(-1)}
            aria-label={`${unidad} anterior`}
            title={`${unidad} anterior`}
          >
            <Icono nombre="flecha-izquierda" className="size-5" />
          </Boton>
          <Boton
            variante="secundario"
            className="w-11 px-0"
            onClick={() => mover(1)}
            aria-label={`${unidad} siguiente`}
            title={`${unidad} siguiente`}
          >
            <Icono nombre="flecha-derecha" className="size-5" />
          </Boton>
          <Boton variante="secundario" onClick={() => ir(hoy)}>
            Hoy
          </Boton>
        </div>
        <div role="group" aria-label="Vista del calendario" className="grid w-full grid-cols-3 rounded-lg bg-hundido p-1 sm:ml-auto sm:flex sm:w-auto xl:order-3">
          {VISTAS.map((v) => (
            <button
              key={v.valor}
              type="button"
              aria-pressed={vista === v.valor}
              onClick={() => ir(fecha, v.valor)}
              className={`min-h-9 rounded-md px-3 text-sm font-medium transition-colors max-sm:min-h-10 sm:px-3.5 ${
                vista === v.valor ? 'bg-superficie text-tinta shadow-tarjeta' : 'text-tinta-suave hover:text-tinta'
              }`}
            >
              {v.texto}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-4">
        <LeyendaCalendario />
      </div>

      {isError && <ErrorCarga error={errorCarga} que="el calendario" onReintentar={refetch} />}

      <div className={isPending ? 'opacity-60' : ''}>
        {vista === 'mes' && !angosta && (
          <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
            <div className="grid grid-cols-7 border-b border-borde bg-sutil text-center text-sm font-medium text-tinta-suave">
              {DIAS_SEMANA.map((d) => (
                <div key={d} className="py-2">
                  {d}
                </div>
              ))}
            </div>
            {semanas.map((filas) => (
              <div key={filas[0].fecha} className="grid grid-cols-7 border-b border-borde last:border-b-0">
                {filas.map((celda) => {
                  const festivo = festivos.get(celda.fecha)
                  return (
                    <div
                      key={celda.fecha}
                      className={`group min-h-28 min-w-0 space-y-1 border-r border-borde p-1.5 last:border-r-0 ${
                        festivo ? 'bg-festivo-suave' : celda.delMes ? '' : 'bg-sutil'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => ir(celda.fecha, 'dia')}
                          aria-label={`Ver el día ${formatoFecha(celda.fecha)}${festivo ? `, festivo: ${festivo}` : ''}`}
                          className="area-tactil rounded-full hover:bg-hundido"
                        >
                          <NumeroDia fecha={celda.fecha} hoy={hoy} festivo={festivo} tenue={!celda.delMes} />
                        </button>
                        {botonAgendarDia(celda.fecha)}
                      </div>
                      {festivo && (
                        <p className="truncate px-1 text-xs font-medium text-festivo" title={festivo}>
                          {festivo}
                        </p>
                      )}
                      {(porFecha.get(celda.fecha) ?? []).map((dia) => (
                        <TrabajoCalendario key={dia.id} dia={dia} onAbrir={abrirDia} />
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        )}

        {vista === 'mes' && angosta && (
          <ListaDias
            fechas={semanas
              .flat()
              .filter((c) => c.delMes)
              .map((c) => c.fecha)}
            porFecha={porFecha}
            festivos={festivos}
            hoy={hoy}
            soloConAlgo
            onAbrir={abrirDia}
            onElegirDia={(f) => ir(f, 'dia')}
            vacio={`No hay trabajos agendados en ${textoMes(anio, mes).toLowerCase()}.`}
          />
        )}

        {vista === 'semana' && !angosta && (
          <div className="grid grid-cols-7 overflow-hidden rounded-xl border border-borde bg-superficie">
            {semana.map((f, i) => {
              const festivo = festivos.get(f)
              return (
                <section
                  key={f}
                  aria-label={textoDia(f)}
                  className={`group flex min-h-80 min-w-0 flex-col border-r border-borde last:border-r-0 ${
                    festivo ? 'bg-festivo-suave' : ''
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-borde px-2 py-2">
                    <button
                      type="button"
                      onClick={() => ir(f, 'dia')}
                      className="area-tactil flex min-w-0 items-center gap-1.5 rounded-full pr-2 text-sm font-medium text-tinta-suave hover:bg-hundido"
                      aria-label={`Ver el día ${formatoFecha(f)}${festivo ? `, festivo: ${festivo}` : ''}`}
                    >
                      <NumeroDia fecha={f} hoy={hoy} festivo={festivo} />
                      {DIAS_SEMANA[i]}
                    </button>
                    {botonAgendarDia(f)}
                  </div>
                  {festivo && <p className="px-2 pt-2 text-xs font-medium text-festivo">{festivo}</p>}
                  <div className="space-y-1.5 p-1.5">
                    {(porFecha.get(f) ?? []).map((dia) => (
                      <TrabajoCalendario key={dia.id} dia={dia} onAbrir={abrirDia} completo />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}

        {vista === 'semana' && angosta && (
          <ListaDias
            fechas={semana}
            porFecha={porFecha}
            festivos={festivos}
            hoy={hoy}
            onAbrir={abrirDia}
            onElegirDia={(f) => ir(f, 'dia')}
            onAgendar={puedeAgendar ? abrirNuevo : undefined}
          />
        )}

        {vista === 'dia' && (
          <div className="space-y-4">
            {angosta && (
              <TiraSemana
                semana={semana}
                elegido={fecha}
                hoy={hoy}
                porFecha={porFecha}
                festivos={festivos}
                onElegir={(f) => ir(f)}
              />
            )}
            {festivos.get(fecha) && (
              <p className="flex items-center gap-2 rounded-lg border border-festivo/30 bg-festivo-suave px-4 py-3 font-medium text-festivo">
                <Icono nombre="calendario" className="size-5" />
                Festivo: {festivos.get(fecha)}
              </p>
            )}
            {delDia.length > 0 ? (
              <ul className="space-y-2">
                {delDia.map((dia) => (
                  <li key={dia.id}>
                    <TrabajoCalendario dia={dia} onAbrir={abrirDia} completo />
                  </li>
                ))}
              </ul>
            ) : (
              !isPending && (
                <div className="rounded-xl border border-dashed border-borde-fuerte px-4 py-8 text-center">
                  <p className="text-tinta-suave">Nada agendado este día.</p>
                  {puedeAgendar && (
                    <Boton variante="secundario" className="mt-3" onClick={() => abrirNuevo(fecha)}>
                      <Icono nombre="agendar" className="size-4" />
                      Agendar un trabajo este día
                    </Boton>
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>

      {!isPending && vista !== 'dia' && delPeriodo.length === 0 && !angosta && (
        <p className="mt-4 text-tinta-suave">
          No hay trabajos agendados {vista === 'mes' ? `en ${textoMes(anio, mes).toLowerCase()}` : 'esta semana'}.
          {puedeAgendar && ' Toca «Agendar un trabajo» o el «+» de cualquier día.'}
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

/** Celular, vista de día: los 7 días de la semana para saltar de uno a otro (punto = tiene trabajos). */
function TiraSemana({
  semana,
  elegido,
  hoy,
  porFecha,
  festivos,
  onElegir,
}: {
  semana: string[]
  elegido: string
  hoy: string
  porFecha: Map<string, DiaAgendado[]>
  festivos: Map<string, string>
  onElegir: (f: string) => void
}) {
  return (
    <div role="group" aria-label="Días de la semana" className="grid grid-cols-7 gap-1">
      {semana.map((f) => {
        const festivo = festivos.get(f)
        const n = porFecha.get(f)?.length ?? 0
        const activo = f === elegido
        return (
          <button
            key={f}
            type="button"
            aria-pressed={activo}
            aria-label={`${textoDia(f)}${festivo ? `, festivo: ${festivo}` : ''}${n ? `, ${n} ${n === 1 ? 'trabajo' : 'trabajos'}` : ''}`}
            onClick={() => onElegir(f)}
            className={`flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg border text-sm transition-colors ${
              activo
                ? 'border-marca bg-marca text-sobre-marca'
                : festivo
                  ? 'border-festivo/30 bg-festivo-suave text-festivo'
                  : 'border-borde bg-superficie text-tinta'
            }`}
          >
            <span className={`text-xs ${activo ? '' : 'text-tinta-suave'}`}>{DIAS_SEMANA[indiceSemana(f)]}</span>
            <span className={`font-semibold tabular-nums ${f === hoy && !activo ? 'underline underline-offset-4' : ''}`}>
              {Number(f.slice(8, 10))}
            </span>
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${n ? (activo ? 'bg-sobre-marca' : 'bg-marca') : 'bg-transparent'}`}
            />
          </button>
        )
      })}
    </div>
  )
}

/** Celular, mes y semana: lista por día (con festivos). `soloConAlgo` oculta los días sin trabajos ni festivo. */
function ListaDias({
  fechas,
  porFecha,
  festivos,
  hoy,
  soloConAlgo = false,
  onAbrir,
  onElegirDia,
  onAgendar,
  vacio,
}: {
  fechas: string[]
  porFecha: Map<string, DiaAgendado[]>
  festivos: Map<string, string>
  hoy: string
  soloConAlgo?: boolean
  onAbrir: (d: DiaAgendado) => void
  onElegirDia: (f: string) => void
  onAgendar?: (f: string) => void
  vacio?: string
}) {
  const visibles = soloConAlgo ? fechas.filter((f) => porFecha.get(f)?.length || festivos.get(f)) : fechas
  const conTrabajos = fechas.some((f) => porFecha.get(f)?.length)
  return (
    <div className="space-y-3">
      {!conTrabajos && vacio && <p className="text-tinta-suave">{vacio}</p>}
      <ul className="space-y-3">
        {visibles.map((f) => {
          const festivo = festivos.get(f)
          const trabajos = porFecha.get(f) ?? []
          return (
            <li
              key={f}
              className={`rounded-xl border p-3 ${festivo ? 'border-festivo/30 bg-festivo-suave' : 'border-borde bg-superficie'}`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <button type="button" onClick={() => onElegirDia(f)} className="area-tactil text-left font-semibold">
                  {textoDia(f).replace(/ de \d{4}$/, '')}
                  {f === hoy && <span className="ml-2 text-sm font-normal text-tinta-suave">(hoy)</span>}
                </button>
                {onAgendar && (
                  <button
                    type="button"
                    onClick={() => onAgendar(f)}
                    aria-label={`Agendar un trabajo el ${formatoFecha(f)}`}
                    className="flex size-9 items-center justify-center rounded-full text-tinta-suave hover:bg-hundido"
                  >
                    <Icono nombre="mas" className="size-4" />
                  </button>
                )}
              </div>
              {festivo && <p className="mb-2 text-sm font-medium text-festivo">Festivo: {festivo}</p>}
              {trabajos.length > 0 ? (
                <div className="space-y-1.5">
                  {trabajos.map((dia) => (
                    <TrabajoCalendario key={dia.id} dia={dia} onAbrir={onAbrir} completo />
                  ))}
                </div>
              ) : (
                !festivo && <p className="text-sm text-tinta-suave">Nada agendado.</p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
