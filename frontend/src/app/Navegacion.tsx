import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useLocation } from 'react-router'
import { Icono } from '../components/Icono'
import { GRUPOS, MODULOS } from './modulos'

type Marca = { top: number; height: number }

/** Orden de entrada de cada título de grupo y módulo, para escalonar la animación del menú del celular. */
const ORDEN = new Map<string, number>(
  GRUPOS.flatMap((g) => [`grupo:${g}`, ...MODULOS.filter((m) => m.grupo === g).map((m) => m.ruta)]).map((clave, i) => [clave, i]),
)
type Etiqueta = { texto: string; top: number; left: number }

/**
 * Lista de módulos por grupo, en blanco y negro (T-63). El módulo activo lleva un fondo negro que se desliza de uno a
 * otro; al pasar el mouse o enfocar con el teclado, gris claro.
 * `colapsado`: solo iconos (los nombres se desvanecen, no se cortan) y el nombre aparece en una etiqueta al lado.
 * `escalonado`: los módulos entran uno tras otro (menú del celular).
 */
export function Navegacion({
  colapsado = false,
  escalonado = false,
  onNavegar,
}: {
  colapsado?: boolean
  escalonado?: boolean
  onNavegar?: () => void
}) {
  const { pathname } = useLocation()
  const nav = useRef<HTMLElement>(null)
  const [marca, setMarca] = useState<Marca | null>(null)
  const [animar, setAnimar] = useState(false)
  const [etiqueta, setEtiqueta] = useState<Etiqueta | null>(null)

  // Ubica el fondo negro bajo el módulo activo. La primera vez sin animación; después se desliza.
  useLayoutEffect(() => {
    const caja = nav.current
    const activo = caja?.querySelector<HTMLElement>('a[aria-current="page"]')
    // Medido contra el propio menú (no `offsetTop`: los módulos que entran animados cambian su referencia).
    const medir = (a: HTMLElement, n: HTMLElement) => {
      const r = a.getBoundingClientRect()
      return { top: r.top - n.getBoundingClientRect().top + n.scrollTop, height: r.height || a.offsetHeight }
    }
    setMarca(activo && caja ? medir(activo, caja) : null)
    if (activo) {
      const id = requestAnimationFrame(() => setAnimar(true))
      return () => cancelAnimationFrame(id)
    }
  }, [pathname])

  const mostrarEtiqueta = (e: React.SyntheticEvent<HTMLElement>, texto: string) => {
    if (!colapsado) return
    const caja = e.currentTarget.getBoundingClientRect()
    setEtiqueta({ texto, top: caja.top + caja.height / 2, left: caja.right + 10 })
  }
  const ocultarEtiqueta = () => setEtiqueta(null)

  const retraso = (clave: string) =>
    escalonado ? { animationDelay: `${60 + (ORDEN.get(clave) ?? 0) * 28}ms` } : undefined
  const entrada = escalonado ? 'motion-safe:animate-deslizar' : ''

  return (
    <nav
      ref={nav}
      className="relative flex-1 overflow-x-hidden overflow-y-auto px-3 pt-3 pb-4"
      aria-label="Módulos"
      onScroll={ocultarEtiqueta}
    >
      {marca && (
        <span
          aria-hidden="true"
          data-testid="marca-activo"
          style={{ top: marca.top, height: marca.height }}
          className={`pointer-events-none absolute inset-x-3 rounded-lg bg-tinta ${
            animar ? 'transition-[top,height] duration-300 ease-salida' : ''
          }`}
        />
      )}
      {GRUPOS.map((grupo, g) => (
        <div key={grupo} className={g > 0 ? 'mt-4' : ''}>
          <div className={`relative mb-1 h-6 ${entrada}`} style={retraso(`grupo:${grupo}`)}>
            <p
              className={`px-3.5 text-[0.8125rem] leading-6 font-medium whitespace-nowrap text-tinta-suave transition-opacity duration-200 ${
                colapsado ? 'opacity-0' : 'opacity-100 delay-100'
              }`}
              aria-hidden={colapsado || undefined}
            >
              {grupo}
            </p>
            {g > 0 && (
              <span
                aria-hidden="true"
                className={`absolute top-1/2 left-1/2 h-px w-6 -translate-x-1/2 bg-borde-fuerte transition-opacity duration-200 ${
                  colapsado ? 'opacity-100 delay-100' : 'opacity-0'
                }`}
              />
            )}
          </div>
          <ul className="space-y-0.5">
            {MODULOS.filter((m) => m.grupo === grupo).map((m) => (
              <li key={m.ruta} style={retraso(m.ruta)} className={entrada}>
                <NavLink
                  to={m.ruta}
                  end={m.ruta === '/'}
                  onClick={() => {
                    ocultarEtiqueta()
                    onNavegar?.()
                  }}
                  onPointerEnter={(e) => mostrarEtiqueta(e, m.nombre)}
                  onPointerLeave={ocultarEtiqueta}
                  onFocus={(e) => mostrarEtiqueta(e, m.nombre)}
                  onBlur={ocultarEtiqueta}
                  className={({ isActive }) =>
                    `group relative flex min-h-10 items-center gap-3 overflow-hidden rounded-lg px-3.5 text-[0.9375rem] transition-colors ${
                      isActive
                        ? `font-medium text-sobre-acento duration-300 ease-salida ${marca ? '' : 'bg-tinta'}`
                        : 'text-tinta-suave duration-150 hover:bg-hundido/70 hover:text-tinta'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icono
                        nombre={m.icono}
                        className={`size-5 shrink-0 transition-transform duration-200 ease-salida ${
                          isActive || colapsado ? '' : 'group-hover:translate-x-0.5'
                        }`}
                      />
                      <span
                        className={`flex-1 truncate whitespace-nowrap transition-[opacity,translate] duration-200 ${
                          colapsado ? '-translate-x-1 opacity-0' : 'opacity-100 delay-75'
                        }`}
                      >
                        {m.nombre}
                      </span>
                      {!m.construido && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs transition-opacity duration-200 ${
                            isActive ? 'bg-sobre-acento/15 text-sobre-acento' : 'bg-hundido text-tinta-suave'
                          } ${colapsado ? 'opacity-0' : 'opacity-100'}`}
                        >
                          Pronto
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {etiqueta &&
        createPortal(
          <span
            aria-hidden="true"
            data-testid="etiqueta-menu"
            style={{ top: etiqueta.top, left: etiqueta.left }}
            className="pointer-events-none fixed z-[60] -translate-y-1/2 rounded-md bg-tinta px-2.5 py-1.5 text-sm font-medium whitespace-nowrap text-sobre-acento shadow-elevada motion-safe:animate-deslizar"
          >
            {etiqueta.texto}
          </span>,
          document.body,
        )}
    </nav>
  )
}
