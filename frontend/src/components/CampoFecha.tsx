import { Campo, type PropsCampoBase } from './Campo'
import { claseEntrada } from './estilos'

interface Props extends PropsCampoBase {
  /** 'AAAA-MM-DD' (formato de la API) o ''. */
  valor: string
  onCambio: (valor: string) => void
  min?: string
  max?: string
  disabled?: boolean
  name?: string
}

/** Fecha con el selector nativo del navegador; entrega 'AAAA-MM-DD'. */
export function CampoFecha({ etiqueta, error, ayuda, nota, obligatorio, valor, onCambio, ...resto }: Props) {
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda} nota={nota} obligatorio={obligatorio}>
      {({ id, describedBy }) => (
        <input
          id={id}
          type="date"
          required={obligatorio}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={claseEntrada(error)}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          {...resto}
        />
      )}
    </Campo>
  )
}
