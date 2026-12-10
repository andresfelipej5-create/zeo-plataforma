import type { InputHTMLAttributes } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { etiqueta: string }

/** Casilla de verificación con área de clic amplia. */
export function Casilla({ etiqueta, className = '', ...resto }: Props) {
  return (
    <label className={`inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-lg ${className}`}>
      <input type="checkbox" className="size-5 cursor-pointer rounded accent-acento" {...resto} />
      <span>{etiqueta}</span>
    </label>
  )
}
