import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Icono, type NombreIcono } from './Icono'

export interface OpcionPestana<T extends string> {
  valor: T
  etiqueta: ReactNode
  /** Número a la derecha (p. ej. cuántos hay en ese estado). */
  conteo?: number | null
  icono?: NombreIcono
  /** Tono del chip activo cuando la pestaña es una alerta («Sin día en el calendario»). */
  tono?: 'normal' | 'alerta'
}

interface Props<T extends string> {
  opciones: OpcionPestana<T>[]
  valor: T
  onCambio: (valor: T) => void
  /** Nombre accesible del grupo («Qué ver», «Filtrar por estado»). */
  etiqueta: string
  /**
   * `vistas`: cambia de vista dentro de la página (subrayado, role=tablist).
   * `filtro`: filtros rápidos con conteo (chips, aria-pressed).
   */
  variante?: 'vistas' | 'filtro'
  className?: string
}

/**
 * Pestañas y filtros rápidos de toda la plataforma (una sola implementación). Con las flechas del teclado se pasa de
 * una a otra.
 */
export function Pestanas<T extends string>({
  opciones,
  valor,
  onCambio,
  etiqueta,
  variante = 'vistas',
  className = '',
}: Props<T>) {
  const grupo = useRef<HTMLDivElement>(null)

  // En el celular las pestañas se deslizan de lado: la elegida queda siempre a la vista entera (no cortada en el borde).
  // Se mueve solo la fila, nunca la página.
  useEffect(() => {
    const fila = grupo.current
    const elegida = fila?.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]')
    if (!fila || !elegida || fila.scrollWidth <= fila.clientWidth) return
    const izquierda = elegida.offsetLeft // la fila es «relative»: es la referencia de offsetLeft
    const derecha = izquierda + elegida.offsetWidth
    if (izquierda < fila.scrollLeft) fila.scrollLeft = izquierda - 16
    else if (derecha > fila.scrollLeft + fila.clientWidth) fila.scrollLeft = derecha - fila.clientWidth + 16
  }, [valor])

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const siguiente = (i + (e.key === 'ArrowRight' ? 1 : -1) + opciones.length) % opciones.length
    const botones = grupo.current?.querySelectorAll<HTMLButtonElement>('button')
    botones?.[siguiente]?.focus()
    if (variante === 'vistas') onCambio(opciones[siguiente].valor)
  }

  if (variante === 'vistas') {
    return (
      <div
        ref={grupo}
        role="tablist"
        aria-label={etiqueta}
        className={`relative -mx-1 flex gap-1 overflow-x-auto border-b pointer-coarse:[scrollbar-width:none] border-borde px-1 ${className}`}
      >
        {opciones.map((o, i) => {
          const activa = o.valor === valor
          return (
            <button
              key={o.valor}
              type="button"
              role="tab"
              aria-selected={activa}
              tabIndex={activa ? 0 : -1}
              onClick={() => onCambio(o.valor)}
              onKeyDown={(e) => alTeclear(e, i)}
              className={`group relative -mb-px flex min-h-11 shrink-0 items-center gap-2 px-3 text-[0.9375rem] font-medium whitespace-nowrap transition-colors duration-150 ${
                activa ? 'text-tinta' : 'text-tinta-suave hover:text-tinta'
              }`}
            >
              {o.icono && <Icono nombre={o.icono} className="size-4" />}
              {o.etiqueta}
              {o.conteo != null && <Conteo activo={activa}>{o.conteo}</Conteo>}
              <span
                aria-hidden="true"
                className={`absolute inset-x-2 bottom-0 h-0.5 rounded-full transition-[background-color,transform] duration-200 ${
                  activa ? 'scale-x-100 bg-tinta' : 'scale-x-0 bg-borde-fuerte group-hover:scale-x-100'
                }`}
              />
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      ref={grupo}
      role="group"
      aria-label={etiqueta}
      // En el celular, una sola fila que se desliza (no cuatro filas de botones); desde tableta, se acomodan en varias.
      className={`relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pointer-coarse:[scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 ${className}`}
    >
      {opciones.map((o, i) => {
        const activa = o.valor === valor
        const alerta = o.tono === 'alerta'
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={activa}
            onClick={() => onCambio(o.valor)}
            onKeyDown={(e) => alTeclear(e, i)}
            className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 whitespace-nowrap text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-150 motion-safe:active:scale-[0.98] ${
              activa
                ? alerta
                  ? 'border-alerta/40 bg-alerta-suave text-alerta'
                  : 'border-acento/30 bg-acento-suave text-acento'
                : 'border-borde bg-superficie text-tinta-suave shadow-tarjeta hover:border-borde-fuerte hover:text-tinta'
            }`}
          >
            {o.icono && <Icono nombre={o.icono} className="size-4" />}
            {o.etiqueta}
            {o.conteo != null && <Conteo activo={activa}>{o.conteo}</Conteo>}
          </button>
        )
      })}
    </div>
  )
}

function Conteo({ activo, children }: { activo: boolean; children: ReactNode }) {
  return (
    <span
      className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs tabular-nums ${
        activo ? 'bg-superficie/80 text-current' : 'bg-hundido text-tinta-suave'
      }`}
    >
      {children}
    </span>
  )
}
