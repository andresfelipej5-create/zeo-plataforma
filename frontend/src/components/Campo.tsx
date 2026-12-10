import { useId, type ReactNode } from 'react'
import { Icono } from './Icono'

export interface PropsCampoBase {
  etiqueta: string
  /** Mensaje de error del campo (se muestra debajo, en rojo). */
  error?: string | null
  /** Ayuda corta debajo del campo. */
  ayuda?: ReactNode
  /** Marca visual de obligatorio. */
  obligatorio?: boolean
}

interface PropsCampo extends PropsCampoBase {
  children: (ids: { id: string; describedBy: string | undefined }) => ReactNode
}

/** Envoltura común: etiqueta + control + ayuda + error. Accesible (label for, aria-describedby). */
export function Campo({ etiqueta, error, ayuda, obligatorio, children }: PropsCampo) {
  const id = useId()
  const idAyuda = ayuda ? `${id}-ayuda` : undefined
  const idError = error ? `${id}-error` : undefined
  const describedBy = [idAyuda, idError].filter(Boolean).join(' ') || undefined
  return (
    <div className="block">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-tinta">
        {etiqueta}
        {obligatorio && (
          <span className="text-peligro" title="Obligatorio">
            {' '}
            *
          </span>
        )}
      </label>
      {children({ id, describedBy })}
      {ayuda && (
        <p id={idAyuda} className="mt-1.5 text-sm text-tinta-suave">
          {ayuda}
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
