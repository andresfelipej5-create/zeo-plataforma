import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Campo, type PropsCampoBase } from './Campo'
import { claseEntrada } from './estilos'

type PropsInput = PropsCampoBase & Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'children'>

/** Campo de texto de una línea (también sirve para email, teléfono y números: `type`). */
export function CampoTexto({ etiqueta, error, ayuda, nota, obligatorio, className = '', ...resto }: PropsInput) {
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda} nota={nota} obligatorio={obligatorio}>
      {({ id, describedBy }) => (
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          required={obligatorio}
          className={`${claseEntrada(error)} ${className}`}
          {...resto}
        />
      )}
    </Campo>
  )
}

type PropsArea = PropsCampoBase & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'children'>

/** Texto de varias líneas (notas, condiciones). */
export function AreaTexto({ etiqueta, error, ayuda, nota, obligatorio, className = '', rows = 3, ...resto }: PropsArea) {
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda} nota={nota} obligatorio={obligatorio}>
      {({ id, describedBy }) => (
        <textarea
          id={id}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${claseEntrada(error)} ${className}`}
          {...resto}
        />
      )}
    </Campo>
  )
}
