import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icono } from '../../components/Icono'
import type { DiaAgendado } from '../proyectos/types'
import { ESTILO_ESTADO, estadoDe, hhmm, textoHora, tituloTrabajo } from './trabajo'

const empresa = (d: DiaAgendado) => (d.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB')

/** Detalle que aparece al pasar el mouse (o al enfocar con el teclado): cliente, lugar, hora, estado y empresa. */
function Detalle({ dia, id }: { dia: DiaAgendado; id: string }) {
  const estilo = ESTILO_ESTADO[estadoDe(dia)]
  return (
    <div id={id} role="tooltip" className="space-y-1.5">
      <p className="font-semibold text-tinta">{tituloTrabajo(dia)}</p>
      {dia.proyecto_descripcion && <p className="text-tinta-suave">{dia.proyecto_descripcion}</p>}
      <p className="flex items-center gap-2">
        <Icono nombre="reloj" className="size-4 text-tinta-suave" />
        {textoHora(dia)}
      </p>
      <p className="flex items-center gap-2">
        <Icono nombre="lugar" className="size-4 text-tinta-suave" />
        {dia.lugar || <span className="text-tinta-suave">Sin lugar</span>}
      </p>
      {dia.descripcion && <p className="text-tinta-suave">Este día: {dia.descripcion}</p>}
      <p className="flex items-center gap-2 pt-0.5 text-tinta-suave">
        <span aria-hidden="true" className={`size-2.5 rounded-sm ${estilo.muestra}`} />
        {estilo.etiqueta} · {empresa(dia)}
      </p>
    </div>
  )
}

const ANCHO = 280

/**
 * Un trabajo en el calendario. Tocarlo abre su panel. Con mouse o teclado muestra su detalle en un globo
 * (en el celular no hay «pasar por encima»: el panel ya muestra todo).
 * `completo`: tarjeta con hora, lugar y estado a la vista (semana y día); si no, una línea (mes).
 */
export function TrabajoCalendario({
  dia,
  onAbrir,
  completo = false,
}: {
  dia: DiaAgendado
  onAbrir: (d: DiaAgendado) => void
  completo?: boolean
}) {
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const globo = useRef<HTMLDivElement>(null)
  const temporizador = useRef<number | undefined>(undefined)
  const [abierto, setAbierto] = useState(false)
  const [posicion, setPosicion] = useState<{ top: number; left: number } | null>(null)
  const estado = estadoDe(dia)
  const estilo = ESTILO_ESTADO[estado]

  useLayoutEffect(() => {
    if (!abierto) return
    const caja = boton.current?.getBoundingClientRect()
    if (!caja) return
    const alto = globo.current?.offsetHeight ?? 0
    const left = Math.min(Math.max(caja.left, 8), window.innerWidth - ANCHO - 8)
    const abajo = caja.bottom + 6 + alto <= window.innerHeight
    setPosicion({ top: abajo ? caja.bottom + 6 : Math.max(caja.top - 6 - alto, 8), left })
  }, [abierto])

  useEffect(() => () => window.clearTimeout(temporizador.current), [])

  const mostrar = () => {
    window.clearTimeout(temporizador.current)
    temporizador.current = window.setTimeout(() => setAbierto(true), 250)
  }
  const ocultar = () => {
    window.clearTimeout(temporizador.current)
    setAbierto(false)
    setPosicion(null)
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={() => {
          ocultar()
          onAbrir(dia)
        }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && mostrar()}
        onPointerLeave={ocultar}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && mostrar()}
        onBlur={ocultar}
        onKeyDown={(e) => e.key === 'Escape' && ocultar()}
        aria-describedby={abierto ? id : undefined}
        className={`relative block w-full rounded-md border-l-4 text-left transition-[filter] hover:brightness-95 ${estilo.caja} ${
          completo ? 'space-y-0.5 px-3 py-2' : 'truncate px-1.5 py-0.5 text-xs'
        }`}
      >
        {completo ? (
          <>
            <span className="flex items-center justify-between gap-2 text-sm">
              <span className="font-medium tabular-nums">{textoHora(dia)}</span>
              <span className="text-xs text-tinta-suave no-underline">{empresa(dia)}</span>
            </span>
            <span className="block truncate font-semibold">{tituloTrabajo(dia)}</span>
            {(dia.lugar || dia.descripcion) && (
              <span className="block truncate text-sm text-tinta-suave">
                {[dia.descripcion, dia.lugar].filter(Boolean).join(' · ')}
              </span>
            )}
            <span className="sr-only">{estilo.etiqueta}</span>
          </>
        ) : (
          <>
            {dia.hora_inicio ? <span className="tabular-nums">{hhmm(dia.hora_inicio)} </span> : ''}
            {tituloTrabajo(dia)}
            {dia.empresa_codigo === 'JB' && <span className="text-tinta-suave"> · JB</span>}
            <span className="sr-only"> · {estilo.etiqueta}</span>
          </>
        )}
      </button>
      {abierto &&
        createPortal(
          <div
            ref={globo}
            style={{ top: posicion?.top ?? -9999, left: posicion?.left ?? -9999, width: ANCHO }}
            className="pointer-events-none fixed z-[60] rounded-xl border border-borde bg-superficie p-3 text-sm shadow-flotante motion-safe:animate-escalar"
          >
            <Detalle dia={dia} id={id} />
          </div>,
          document.body,
        )}
    </>
  )
}

/** Leyenda de colores: estados del trabajo y festivo. Siempre visible. */
export function LeyendaCalendario() {
  return (
    <ul aria-label="Leyenda de colores" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-tinta-suave">
      {Object.values(ESTILO_ESTADO).map((e) => (
        <li key={e.etiqueta} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded-sm ${e.muestra}`} />
          {e.etiqueta}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-3 rounded-sm border border-festivo bg-festivo-suave" />
        Festivo
      </li>
    </ul>
  )
}
