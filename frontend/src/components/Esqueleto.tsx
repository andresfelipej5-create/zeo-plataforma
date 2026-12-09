/** Bloque gris que «respira» mientras llegan los datos: la página no salta cuando aparecen. */
export function Esqueleto({ className = 'h-4 w-full' }: { className?: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-hundido motion-safe:animate-brillo ${className}`} />
}

/** Esqueleto de una lista o bloque de datos (cartera, facturas, movimientos) mientras llegan. */
export function CargandoBloque({ filas = 4, texto }: { filas?: number; texto?: string }) {
  return (
    <div className="space-y-3 rounded-xl border border-borde bg-superficie p-5" aria-busy="true">
      <CargandoAccesible texto={texto} />
      <Esqueleto className="h-5 w-1/3" />
      {Array.from({ length: filas }, (_, i) => (
        <Esqueleto key={i} className="h-10 w-full" />
      ))}
    </div>
  )
}

/** Texto para lectores de pantalla mientras se ven esqueletos. */
export function CargandoAccesible({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <span role="status" className="sr-only">
      {texto}
    </span>
  )
}
