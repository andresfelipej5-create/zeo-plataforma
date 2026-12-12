import type { SelectHTMLAttributes } from 'react'
import { claseEntrada } from './estilos'
import { Icono } from './Icono'

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  /** Con error, el borde se marca en rojo (el mensaje lo muestra quien lo usa). */
  error?: string | null
}

/**
 * Lista desplegable sin etiqueta propia, con el mismo aspecto que CampoSelect (borde, altura y flecha). Para listas
 * dentro de tablas o ítems que ya tienen su etiqueta. Nunca usar un `<select>` suelto: se vería distinto.
 */
export function Desplegable({ error, className = '', children, ...resto }: Props) {
  return (
    <div className="relative">
      <select
        aria-invalid={error ? true : undefined}
        className={`${claseEntrada(error)} cursor-pointer appearance-none pr-10 ${className}`}
        {...resto}
      >
        {children}
      </select>
      <Icono
        nombre="flecha-abajo"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-tinta-suave"
      />
    </div>
  )
}
