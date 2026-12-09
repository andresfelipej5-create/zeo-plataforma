import { useRef, useState } from 'react'
import { NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { Icono } from '../components/Icono'
import { MenuDesplegable } from '../components/MenuDesplegable'
import { ZonaNotificaciones } from '../components/Notificaciones'
import { useCapaModal } from '../components/useCapaModal'
import { useAuth } from '../features/auth/AuthContext'
import { SelectorEmpresa } from '../features/empresa/SelectorEmpresa'
import { AvisoRecordatorio, CampanaRecordatorio } from '../features/inicio/Recordatorio'
import { useMedia } from '../lib/useMedia'
import { Logo } from './Logo'
import { GRUPOS, MODULOS, moduloDeRuta } from './modulos'
import { useMenuColapsado } from './useMenuColapsado'

const ID_MENU = 'menu-principal'

/**
 * Marco de la aplicación. En escritorio: menú lateral agrupado que se puede ocultar (queda con iconos). En celular y
 * tableta vertical: el menú se abre encima con el botón «Abrir menú» y libera todo el ancho para el contenido.
 */
export function AppLayout() {
  const { usuario, cargando, cerrarSesion } = useAuth()
  const { colapsado, alternar } = useMenuColapsado()
  const angosta = useMedia('(max-width: 767px)')
  const [cajonAbierto, setCajonAbierto] = useState(false)
  const { pathname } = useLocation()
  const modulo = moduloDeRuta(pathname)

  if (cargando) return <PantallaCargando />
  if (!usuario) return <Navigate to="/ingresar" replace />

  const nombreUsuario = usuario.first_name || usuario.username
  const nombreCompleto = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.username

  return (
    <div className="flex min-h-screen">
      {!angosta && (
        <aside
          id={ID_MENU}
          className={`sticky top-0 flex h-screen shrink-0 flex-col overflow-hidden border-r border-borde bg-superficie transition-[width] duration-300 ease-salida print:hidden ${
            colapsado ? 'w-[4.5rem]' : 'w-64'
          }`}
        >
          <div className={`flex h-16 shrink-0 items-center ${colapsado ? 'justify-center' : 'px-6'}`}>
            <Logo compacto={colapsado} />
          </div>
          <Navegacion colapsado={colapsado} />
        </aside>
      )}

      {angosta && cajonAbierto && <CajonMenu onCerrar={() => setCajonAbierto(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-borde bg-superficie/85 px-3 backdrop-blur-md backdrop-saturate-150 sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {angosta ? (
              <button
                type="button"
                onClick={() => setCajonAbierto(true)}
                aria-label="Abrir menú"
                aria-expanded={cajonAbierto}
                className="flex size-10 items-center justify-center rounded-lg text-tinta transition-colors hover:bg-hundido"
              >
                <Icono nombre="menu" />
              </button>
            ) : (
              <button
                type="button"
                onClick={alternar}
                aria-controls={ID_MENU}
                aria-expanded={!colapsado}
                aria-label={colapsado ? 'Mostrar menú' : 'Ocultar menú'}
                title={colapsado ? 'Mostrar menú' : 'Ocultar menú'}
                className="flex size-10 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
              >
                <Icono nombre={colapsado ? 'menu-mostrar' : 'menu-ocultar'} />
              </button>
            )}
            {modulo && (
              <p className="hidden min-w-0 items-center gap-2 text-sm text-tinta-suave lg:flex">
                <span className="h-5 w-px bg-borde" aria-hidden="true" />
                <span className="truncate">{modulo.grupo}</span>
                <Icono nombre="flecha-derecha" className="size-3.5 text-tinta-tenue" />
                <span className="truncate font-medium text-tinta">{modulo.nombre}</span>
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3">
            <SelectorEmpresa />
            <CampanaRecordatorio />
            <MenuDesplegable
              etiqueta={`Cuenta de ${nombreUsuario}`}
              claseBoton="flex items-center gap-2 rounded-full p-0.5 pr-0.5 transition-colors hover:bg-hundido sm:pr-3"
              boton={
                <>
                  <span
                    aria-hidden="true"
                    className="flex size-9 items-center justify-center rounded-full bg-marca text-sm font-semibold text-sobre-marca"
                  >
                    {nombreUsuario.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden text-sm font-medium text-tinta sm:inline">{nombreUsuario}</span>
                  <Icono nombre="flecha-abajo" className="hidden size-4 text-tinta-suave sm:block" />
                </>
              }
            >
              {(cerrar) => (
                <>
                  <div className="border-b border-borde px-3 pt-2 pb-3">
                    <p className="font-medium">{nombreCompleto}</p>
                    {usuario.roles.length > 0 && (
                      <p className="text-sm text-tinta-suave">{usuario.roles.join(' · ')}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      cerrar()
                      void cerrarSesion()
                    }}
                    className="mt-1 flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 text-left text-tinta-suave transition-colors hover:bg-peligro-suave hover:text-peligro"
                  >
                    <Icono nombre="salir" className="size-4" />
                    Salir
                  </button>
                </>
              )}
            </MenuDesplegable>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[90rem] flex-1 p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">
          <AvisoRecordatorio />
          <div key={pathname} className="motion-safe:animate-aparecer">
            <Outlet />
          </div>
        </main>
      </div>
      <ZonaNotificaciones />
    </div>
  )
}

/** Lista de módulos por grupo. Oculta (`colapsado`): solo iconos, con el nombre como ayuda al pasar el mouse. */
function Navegacion({ colapsado = false, onNavegar }: { colapsado?: boolean; onNavegar?: () => void }) {
  return (
    <nav className="flex-1 overflow-x-hidden overflow-y-auto px-3 pt-1 pb-4" aria-label="Módulos">
      {GRUPOS.map((grupo, g) => (
        <div key={grupo} className={g > 0 ? 'mt-5' : ''}>
          {colapsado ? (
            g > 0 && <div className="mx-auto mb-3 h-px w-6 bg-borde" aria-hidden="true" />
          ) : (
            <p className="mb-1.5 px-3 text-xs font-semibold tracking-wider whitespace-nowrap text-tinta-tenue uppercase">
              {grupo}
            </p>
          )}
          <ul className="space-y-0.5">
            {MODULOS.filter((m) => m.grupo === grupo).map((m) => (
              <li key={m.ruta}>
                <NavLink
                  to={m.ruta}
                  end={m.ruta === '/'}
                  onClick={onNavegar}
                  title={colapsado ? m.nombre : undefined}
                  className={({ isActive }) =>
                    `group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[0.9375rem] transition-colors duration-150 ${
                      colapsado ? 'justify-center' : ''
                    } ${
                      isActive
                        ? 'bg-hundido font-medium text-tinta'
                        : 'text-tinta-suave hover:bg-sutil hover:text-tinta'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        aria-hidden="true"
                        className={`absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-marca transition-transform duration-200 ${
                          isActive ? 'scale-y-100' : 'scale-y-0'
                        }`}
                      />
                      <Icono
                        nombre={m.icono}
                        className={`size-5 transition-transform duration-150 group-hover:scale-105 ${
                          isActive ? 'text-tinta' : ''
                        }`}
                      />
                      {!colapsado && <span className="flex-1 truncate whitespace-nowrap">{m.nombre}</span>}
                      {colapsado && <span className="sr-only">{m.nombre}</span>}
                      {!m.construido && !colapsado && (
                        <span className="rounded-full bg-hundido px-2 py-0.5 text-xs text-tinta-suave">Pronto</span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

/** Menú del celular: entra por la izquierda, encima del contenido. */
function CajonMenu({ onCerrar }: { onCerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const botonCerrar = useRef<HTMLButtonElement>(null)
  const { saliendo, cerrar } = useCapaModal({ abierto: true, onCerrar, caja, inicial: botonCerrar })
  return (
    <div className="fixed inset-0 z-40 print:hidden">
      <div
        className={`absolute inset-0 bg-tinta/25 backdrop-blur-[2px] ${saliendo ? 'opacity-0 transition-opacity duration-200' : 'motion-safe:animate-desvanecer'}`}
        aria-hidden="true"
        onClick={cerrar}
      />
      <div
        ref={caja}
        id={ID_MENU}
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        className={`relative flex h-full w-72 max-w-[85vw] flex-col bg-superficie shadow-panel transition-transform duration-200 ${
          saliendo ? '-translate-x-full' : 'motion-safe:animate-deslizar'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Logo />
          <button
            ref={botonCerrar}
            type="button"
            onClick={cerrar}
            aria-label="Cerrar menú"
            className="flex size-10 items-center justify-center rounded-lg text-tinta-suave hover:bg-hundido hover:text-tinta"
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        {/* Al elegir un módulo el menú se cierra sin animación: la página nueva ya está entrando. */}
        <Navegacion onNavegar={onCerrar} />
      </div>
    </div>
  )
}

function PantallaCargando() {
  return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-4 text-tinta-suave">
      <Logo />
      <span className="flex items-center gap-2 text-sm">
        <Icono nombre="cargando" className="size-4 motion-safe:animate-spin" />
        Cargando…
      </span>
    </div>
  )
}
