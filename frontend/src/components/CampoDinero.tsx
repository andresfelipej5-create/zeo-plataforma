import { useState } from 'react'
import { decimalAEntrada, entradaADecimal, limpiarEntradaDinero } from '../lib/dinero'
import { Campo, type PropsCampoBase } from './Campo'
import { claseEntrada } from './estilos'

interface PropsEntrada {
  /** Valor como texto decimal de la API: "1234567.00" (o "" si está vacío). */
  valor: string
  /** Recibe el valor como texto decimal: "1234567.00" (o ""). */
  onCambio: (valor: string) => void
  disabled?: boolean
  name?: string
  id?: string
  error?: string | null
  required?: boolean
  'aria-label'?: string
  'aria-describedby'?: string
  className?: string
}

/**
 * Entrada de dinero sin etiqueta (para filas de tablas): se ve "$ 1.234.567", entrega "1234567.00".
 * Acepta coma para centavos. Nunca usa float.
 */
export function EntradaDinero({ valor, onCambio, error, className = '', ...resto }: PropsEntrada) {
  const [texto, setTexto] = useState(() => decimalAEntrada(valor))
  const [valorPrevio, setValorPrevio] = useState(valor)

  // Si el valor cambia desde fuera (p. ej. al cargar el registro), se actualiza el texto visible.
  if (valor !== valorPrevio) {
    setValorPrevio(valor)
    if (entradaADecimal(texto) !== valor) setTexto(decimalAEntrada(valor))
  }

  return (
    <div className={`relative ${className}`}>
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-tinta-suave">$</span>
      <input
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        className={`${claseEntrada(error)} pl-7 text-right tabular-nums`}
        value={texto}
        onChange={(e) => {
          const limpio = limpiarEntradaDinero(e.target.value)
          const decimal = entradaADecimal(limpio)
          setTexto(limpio)
          setValorPrevio(decimal)
          onCambio(decimal)
        }}
        {...resto}
      />
    </div>
  )
}

interface Props extends PropsCampoBase {
  valor: string
  onCambio: (valor: string) => void
  disabled?: boolean
  name?: string
}

/** Campo de dinero con etiqueta, ayuda y error. */
export function CampoDinero({ etiqueta, error, ayuda, nota, obligatorio, ...resto }: Props) {
  return (
    <Campo etiqueta={etiqueta} error={error} ayuda={ayuda} nota={nota} obligatorio={obligatorio}>
      {({ id, describedBy }) => (
        <EntradaDinero id={id} aria-describedby={describedBy} error={error} required={obligatorio} {...resto} />
      )}
    </Campo>
  )
}
