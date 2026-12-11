import { useId, type ReactNode } from 'react'
import { Ayuda } from './Ayuda'
import { Icono } from './Icono'

export interface PropsCampoBase {
  etiqueta: string
  /** Mensaje de error del campo (se muestra debajo, en rojo). */
  error?: string | null
  /** Explicación del campo: va en un ⓘ junto a la etiqueta y se abre cuando se necesita (UX_UI.md §7). */
  ayuda?: ReactNode
  /** Nota corta que debe verse siempre, porque cambia según lo elegido (p. ej. «Se calcula solo»). */
  nota?: ReactNode
  /** Marca visual de obligatorio. */
  obligatorio?: boolean
}

interface PropsCampo extends PropsCampoBase {
  children: (ids: { id: string; describedBy: string | undefined }) => ReactNode
}

/**
 * Envoltura común: etiqueta (+ ⓘ de ayuda) + control + nota + error. Accesible: label for y aria-describedby, que
 * incluye la ayuda aunque esté guardada en el ⓘ (texto solo para lectores de pantalla).
 */
export function Campo({ etiqueta, error, ayuda, nota, obligatorio, children }: PropsCampo) {
  const id = useId()
  const idAyuda = ayuda ? `${id}-ayuda` : undefined
  const idNota = nota ? `${id}-nota` : undefined
  const idError = error ? `${id}-error` : undefined
  const describedBy = [idNota, idAyuda, idError].filter(Boolean).join(' ') || undefined
  return (
    <div className="block">
      <div className="mb-1.5 flex min-h-6 items-center gap-1">
        <label htmlFor={id} className="text-sm font-medium text-tinta">
          {etiqueta}
          {obligatorio && (
            <span className="text-peligro" title="Obligatorio">
              {' '}
              *
            </span>
          )}
        </label>
        {ayuda && (
          <Ayuda sobre={etiqueta} className="-my-1">
            {ayuda}
          </Ayuda>
        )}
      </div>
      {children({ id, describedBy })}
      {ayuda && (
        <span id={idAyuda} className="sr-only">
          {ayuda}
        </span>
      )}
      {nota && (
        <p id={idNota} className="mt-1.5 text-sm text-tinta-suave">
          {nota}
        </p>
      )}
      {error && (
        <p id={idError} className="mt-1.5 flex items-start gap-1.5 text-sm text-peligro motion-safe:animate-aparecer">
          <Icono nombre="peligro" className="mt-0.5 size-4" />
          {error}
        </p>
      )}
    </div>
  )
}
