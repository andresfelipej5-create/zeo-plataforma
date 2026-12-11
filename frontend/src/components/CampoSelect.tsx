import type { SelectHTMLAttributes } from 'react'
import { Campo, type PropsCampoBase } from './Campo'
import { claseEntrada } from './estilos'
import { Icono } from './Icono'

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
        <div className="relative">
          <select
            id={id}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            required={obligatorio}
            className={`${claseEntrada(error)} cursor-pointer appearance-none pr-10`}
            {...resto}
          >
            {opcionVacia !== undefined && <option value="">{opcionVacia}</option>}
            {opciones.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </select>
          <Icono
            nombre="flecha-abajo"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-tinta-suave"
          />
        </div>
      )}
    </Campo>
  )
}
