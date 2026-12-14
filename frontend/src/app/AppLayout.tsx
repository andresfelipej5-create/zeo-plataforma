import { useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigation } from 'react-router'
import { Icono } from '../components/Icono'
import { MenuDesplegable } from '../components/MenuDesplegable'
import { ZonaNotificaciones } from '../components/Notificaciones'
import { useCapaModal } from '../components/useCapaModal'
import { useAuth } from '../features/auth/AuthContext'
import { SelectorEmpresa } from '../features/empresa/SelectorEmpresa'
import { AvisoRecordatorio, CampanaRecordatorio } from '../features/inicio/Recordatorio'
import { useMedia } from '../lib/useMedia'
import { GuiaModulo } from './GuiaModulo'
import { Logo } from './Logo'
import { moduloDeRuta } from './modulos'
import { Navegacion } from './Navegacion'
import { useMenuColapsado } from './useMenuColapsado'

const ID_MENU = 'menu-principal'

/**
 * Marco de la aplicación. En escritorio: menú lateral agrupado que se puede ocultar (queda con iconos). En celular y
 * tableta vertical: el menú se abre encima con el botón «Abrir menú» y libera todo el ancho para el contenido.
 */
export function AppLayout() {
  const { usuario, cargando, cerrarSesion } = useAuth()
  const { colapsado, alternar } = useMenuColapsado()
  // Celular y tableta vertical (menos de 1024 px): menú en cajón; así el contenido usa todo el ancho.
  const angosta = useMedia('(max-width: 1023px)')
  const [cajonAbierto, setCajonAbierto] = useState(false)
  const { pathname, search } = useLocation()
  const modulo = moduloDeRuta(pathname)
  const navegando = useNavigation().state === 'loading'

  // El título de la pestaña dice en qué módulo está (útil con varias pestañas y para lectores de pantalla).
  useEffect(() => {
    document.title = modulo ? `${modulo.nombre} · ZËO` : 'ZËO · Control'
  }, [modulo])

  if (cargando) return <PantallaCargando />
  if (!usuario) return <Navigate to="/ingresar" replace state={{ desde: pathname + search }} />

  const nombreUsuario = usuario.first_name || usuario.username
  const nombreCompleto = [usuario.first_name, usuario.last_name].filter(Boolean).join(' ') || usuario.username

  return (
    <div className="flex min-h-screen">
      {!angosta && (
        <aside
          id={ID_MENU}
          className={`sticky top-0 flex h-screen shrink-0 flex-col overflow-hidden border-r border-borde bg-superficie text-tinta transition-[width] duration-300 ease-salida print:hidden ${
            colapsado ? 'w-[4.5rem]' : 'w-64'
          }`}
        >
          <div className={`flex h-16 shrink-0 items-center border-b border-borde ${colapsado ? 'justify-center' : 'px-6'}`}>
            <Logo key={colapsado ? 'z' : 'zeo'} compacto={colapsado} />
          </div>
          <Navegacion colapsado={colapsado} />
        </aside>
      )}

      {angosta && cajonAbierto && <CajonMenu onCerrar={() => setCajonAbierto(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        {navegando && <BarraCargando />}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-borde bg-superficie/85 px-3 backdrop-blur-md backdrop-saturate-150 sm:px-6 print:hidden">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            {angosta ? (
              <button
                type="button"
                onClick={() => setCajonAbierto(true)}
                aria-label="Abrir menú"
                aria-expanded={cajonAbierto}
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-tinta transition-colors hover:bg-hundido"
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
                className="flex size-10 shrink-0 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
              >
                <Icono key={String(colapsado)} nombre={colapsado ? 'menu-mostrar' : 'menu-ocultar'} className="size-5 motion-safe:animate-escalar" />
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
            <GuiaModulo modulo={modulo} />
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

/** Menú del celular: entra por la izquierda, encima del contenido. */
function CajonMenu({ onCerrar }: { onCerrar: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const botonCerrar = useRef<HTMLButtonElement>(null)
  const { saliendo, cerrar } = useCapaModal({ abierto: true, onCerrar, caja, inicial: botonCerrar })
  return (
    <div className="fixed inset-0 z-40 print:hidden">
      <div
        className={`absolute inset-0 bg-tinta/30 backdrop-blur-[3px] ${saliendo ? 'opacity-0 transition-opacity duration-200' : 'motion-safe:animate-desvanecer'}`}
        aria-hidden="true"
        onClick={cerrar}
      />
      <div
        ref={caja}
        id={ID_MENU}
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        className={`relative flex h-full w-72 max-w-[85vw] flex-col border-r border-borde bg-superficie text-tinta shadow-flotante transition-transform duration-200 ${
          saliendo ? '-translate-x-full' : 'motion-safe:animate-deslizar'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-borde px-5">
          <Logo />
          <button
            ref={botonCerrar}
            type="button"
            onClick={cerrar}
            aria-label="Cerrar menú"
            className="flex size-10 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        {/* Al elegir un módulo el menú se cierra sin animación: la página nueva ya está entrando. */}
        <Navegacion escalonado onNavegar={onCerrar} />
      </div>
    </div>
  )
}

/** Línea fina arriba mientras se descarga la pantalla elegida (la anterior sigue visible, nada se congela). */
function BarraCargando() {
  return (
    <div role="progressbar" aria-label="Abriendo la página" className="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-hundido print:hidden">
      <div className="h-full w-1/3 bg-tinta motion-safe:animate-avanzar" />
    </div>
  )
}

export function PantallaCargando() {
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
