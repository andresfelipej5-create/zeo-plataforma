import { CargandoAccesible, Esqueleto } from './Esqueleto'

/** Esqueleto de una ficha (título, descripción y dos bloques) mientras llegan sus datos. */
export function CargandoFicha() {
  return (
    <div className="space-y-6" aria-busy="true">
      <CargandoAccesible />
      <div className="space-y-3">
        <Esqueleto className="h-3.5 w-24" />
        <Esqueleto className="h-8 w-72 max-w-full" />
        <Esqueleto className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div className="space-y-4 rounded-xl border border-borde bg-superficie p-6">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Esqueleto className="h-3 w-28" />
              <Esqueleto className="h-11 w-full" />
            </div>
          ))}
        </div>
        <div className="h-64 rounded-xl border border-borde bg-superficie p-6">
          <Esqueleto className="h-4 w-1/2" />
        </div>
      </div>
    </div>
  )
}
