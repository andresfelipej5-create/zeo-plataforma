import { useLocation } from 'react-router'
import { MODULOS } from '../app/modulos'

/** Página honesta para módulos aún no construidos: no simula datos. */
export function PendientePage() {
  const { pathname } = useLocation()
  const modulo = MODULOS.find((m) => m.ruta === pathname)
  return (
    <section className="max-w-xl rounded-2xl bg-superficie p-8">
      <h1 className="text-2xl font-semibold">{modulo?.nombre ?? 'Módulo'}</h1>
      <p className="mt-2 text-tinta-suave">
        Este módulo todavía no está construido. Se desarrolla en la etapa {modulo?.etapa ?? '—'} del plan
        (docs/DEVELOPMENT_ROADMAP.md).
      </p>
    </section>
  )
}
