import type { SelectHTMLAttributes } from 'react'
import { Campo, type PropsCampoBase } from './Campo'
import { Desplegable } from './Desplegable'

export interface OpcionSelect {
  valor: string
  etiqueta: string
}

type Props = PropsCampoBase &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id' | 'children'> & {
    opciones: OpcionSelect[]
    /** Texto de la opción vacía; si se omite, no hay opción vacía. */
    opcionVacia?: string
  }

/** Lista desplegable para pocas opciones fijas. Para listas largas use SelectorBuscable. */
export function CampoSelect({ etiqueta, error, ayuda, nota, obligatorio, opciones, opcionVacia, ...resto }: Props) {
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda} nota={nota} obligatorio={obligatorio}>
      {({ id, describedBy }) => (
        <Desplegable id={id} error={error} aria-describedby={describedBy} required={obligatorio} {...resto}>
          {opcionVacia !== undefined && <option value="">{opcionVacia}</option>}
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </Desplegable>
      )}
    </Campo>
  )
}
