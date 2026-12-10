const LETRAS = ['Z', 'Ë', 'O']

/**
 * Logo de texto "ZËO" (provisional hasta tener el logo oficial, P-16).
 * Las letras aparecen una tras otra al cargar; al pasar el mouse se separan y la Ë "salta".
 * Compacto (menú oculto): una «Z» en un cuadro negro.
 */
export function Logo({ compacto = false }: { compacto?: boolean }) {
  if (compacto) {
    return (
      <span
        aria-label="ZËO"
        className="flex size-9 select-none items-center justify-center rounded-lg bg-marca font-display text-lg font-semibold text-sobre-marca motion-safe:animate-aparecer"
      >
        <span aria-hidden="true">Z</span>
      </span>
    )
  }
  return (
    <span className="group inline-flex select-none items-baseline font-display font-semibold" aria-label="ZËO">
      {LETRAS.map((letra, i) => (
        <span
          key={letra}
          aria-hidden="true"
          style={{ animationDelay: `${i * 90}ms` }}
          className={`inline-block text-2xl tracking-tight transition-all duration-300 motion-safe:animate-aparecer ${
            i === 1 ? 'group-hover:-translate-y-1 group-hover:text-acento' : ''
          } ${i > 0 ? 'group-hover:ml-1' : ''}`}
        >
          {letra}
        </span>
      ))}
    </span>
  )
}
