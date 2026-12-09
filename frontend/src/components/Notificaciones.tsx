import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Icono } from './Icono'
import type { Tono } from './Insignia'
import { descartar, notificacionesActuales, suscribir, type Notificacion } from './notificar'
import { ICONO_TONO } from './tonos'

const DURACION = 6000

const COLOR_ICONO: Record<Tono, string> = {
  exito: 'text-exito',
  alerta: 'text-alerta',
  peligro: 'text-peligro',
  neutro: 'text-tinta-suave',
  acento: 'text-acento',
}

/** Zona donde aparecen las notificaciones. Va una sola vez, en el marco de la aplicación. */
export function ZonaNotificaciones() {
  const notificaciones = useSyncExternalStore(suscribir, notificacionesActuales)
  return (
    <section
      aria-label="Notificaciones"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-60 flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:items-end print:hidden"
    >
      {notificaciones.map((n) => (
        <Tostada key={n.id} notificacion={n} />
      ))}
    </section>
  )
}

/** Una notificación: se va sola, pero se queda mientras el mouse o el foco estén encima (para alcanzar a leerla). */
function Tostada({ notificacion: n }: { notificacion: Notificacion }) {
  const temporizador = useRef<number | undefined>(undefined)
  const restante = useRef(DURACION)
  const inicio = useRef(0)

  function arrancar() {
    window.clearTimeout(temporizador.current)
    inicio.current = Date.now()
    temporizador.current = window.setTimeout(() => descartar(n.id), restante.current)
  }
  function pausar() {
    if (temporizador.current === undefined) return
    window.clearTimeout(temporizador.current)
    temporizador.current = undefined
    restante.current = Math.max(1500, restante.current - (Date.now() - inicio.current))
  }

  useEffect(() => {
    arrancar()
    return () => window.clearTimeout(temporizador.current)
    // Solo al aparecer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      onMouseEnter={pausar}
      onMouseLeave={arrancar}
      onFocus={pausar}
      onBlur={arrancar}
      role={n.tono === 'peligro' ? 'alert' : 'status'}
      className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border border-borde bg-superficie py-3 pr-2 pl-4 shadow-flotante motion-safe:animate-notificar"
    >
      <Icono nombre={ICONO_TONO[n.tono]} className={`mt-0.5 size-5 ${COLOR_ICONO[n.tono]}`} />
      <p className="min-w-0 flex-1 text-tinta">{n.mensaje}</p>
      {n.accion && (
        <button
          type="button"
          onClick={() => {
            n.accion?.alHacer()
            descartar(n.id)
          }}
          className="min-h-9 shrink-0 rounded-lg px-2 text-sm font-medium text-acento hover:bg-acento-suave"
        >
          {n.accion.etiqueta}
        </button>
      )}
      <button
        type="button"
        onClick={() => descartar(n.id)}
        aria-label="Cerrar notificación"
        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-tinta-suave hover:bg-hundido hover:text-tinta"
      >
        <Icono nombre="cerrar" className="size-4" />
      </button>
    </div>
  )
}
