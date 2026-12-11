import { isRouteErrorResponse, Link, useRouteError } from 'react-router'
import { Boton } from '../components/Boton'
import { EstadoVacio } from '../components/EstadoVacio'
import { Icono } from '../components/Icono'
import { Logo } from './Logo'

/** ¿El navegador no pudo bajar una parte de la plataforma? Suele pasar justo después de publicar una versión nueva. */
function esVersionNueva(error: unknown): boolean {
  const texto = error instanceof Error ? error.message : String(error ?? '')
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading/i.test(texto)
}

/**
 * Pantalla cuando una página falla al mostrarse (en vez del mensaje técnico en inglés de React Router).
 * Con `dentro`, se muestra dentro del marco (con el menú) para que la persona pueda irse a otro módulo.
 * Explica qué pasó y ofrece recargar o volver al inicio; el detalle técnico queda en la consola para soporte.
 */
export function PaginaError({ dentro = false }: { dentro?: boolean }) {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) return <PaginaNoEncontrada />
  console.error(error)
  const nueva = esVersionNueva(error)
  return (
    <main className={`flex items-center justify-center ${dentro ? 'py-10' : 'min-h-screen p-6'}`}>
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-borde bg-superficie p-8 shadow-elevada motion-safe:animate-escalar">
        {!dentro && <Logo />}
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">
            {nueva ? 'Hay una versión nueva de la plataforma' : 'Esta pantalla tuvo un problema'}
          </h1>
          <p className="text-tinta-suave">
            {nueva
              ? 'Recargue la página para usarla. Lo que ya guardó no se pierde.'
              : 'No es algo que usted haya hecho mal. Recargue la página; si vuelve a pasar, avise a soporte. Lo que ya guardó no se pierde.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Boton icono="reintentar" onClick={() => window.location.reload()}>
            Recargar la página
          </Boton>
          <a
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-borde px-5 font-medium transition-colors hover:bg-sutil"
          >
            <Icono nombre="inicio" className="size-[1.125rem]" />
            Ir al inicio
          </a>
        </div>
      </div>
    </main>
  )
}

/** Dirección que no existe dentro de la plataforma (enlace viejo o mal copiado). */
export function PaginaNoEncontrada() {
  return (
    <EstadoVacio
      icono="buscar"
      titulo="Esta página no existe"
      descripcion="Puede que el enlace esté incompleto o que la página haya cambiado de lugar. Use el menú o vuelva al inicio."
      accion={
        <Link
          to="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-acento px-5 font-medium text-sobre-acento transition-colors hover:bg-acento-hover"
        >
          <Icono nombre="inicio" className="size-[1.125rem]" />
          Ir al inicio
        </Link>
      }
    />
  )
}
