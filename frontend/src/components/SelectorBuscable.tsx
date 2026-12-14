import { useId, useState, type KeyboardEvent } from 'react'
import { claseEntrada } from './estilos'
import { Icono } from './Icono'

export interface OpcionBuscable {
  valor: number | string
  etiqueta: string
  /** Texto secundario (p. ej. NIT). */
  detalle?: string
}

interface Props {
  etiqueta: string
  opciones: OpcionBuscable[]
  /** Valor elegido (o null). */
  valor: number | string | null
  /** Etiqueta del valor elegido cuando no está en `opciones` (p. ej. al editar un registro). */
  etiquetaValor?: string
  onCambio: (valor: number | string | null, opcion: OpcionBuscable | null) => void
  /** Búsqueda en el servidor: el padre filtra `opciones`. Sin esta función, se filtra aquí. */
  onBuscar?: (texto: string) => void
  /** Si se pasa, aparece "Crear «texto»" al final de la lista. */
  onCrear?: (texto: string) => void
  cargando?: boolean
  error?: string | null
  obligatorio?: boolean
  disabled?: boolean
  placeholder?: string
}

function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/** Lista con búsqueda (clientes, proveedores…), con opción de crear uno nuevo desde ahí mismo. */
export function SelectorBuscable({
  etiqueta,
  opciones,
  valor,
  etiquetaValor,
  onCambio,
  onBuscar,
  onCrear,
  cargando = false,
  error,
  obligatorio,
  disabled,
  placeholder = 'Escribe para buscar…',
}: Props) {
  const id = useId()
  const idLista = `${id}-lista`
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activa, setActiva] = useState(0)

  const seleccionada = opciones.find((o) => o.valor === valor)
  const etiquetaSeleccionada = seleccionada?.etiqueta ?? (valor !== null ? (etiquetaValor ?? '') : '')

  const visibles = onBuscar
    ? opciones
    : opciones.filter((o) => normalizar(`${o.etiqueta} ${o.detalle ?? ''}`).includes(normalizar(texto)))
  const mostrarCrear = Boolean(onCrear && texto.trim())
  const totalItems = visibles.length + (mostrarCrear ? 1 : 0)

  function elegir(opcion: OpcionBuscable) {
    onCambio(opcion.valor, opcion)
    setTexto('')
    setAbierto(false)
  }

  function crear() {
    onCrear?.(texto.trim())
    setTexto('')
    setAbierto(false)
  }

  function teclado(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAbierto(true)
      setActiva((a) => Math.min(a + 1, totalItems - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiva((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Enter' && abierto) {
      e.preventDefault()
      if (activa < visibles.length) elegir(visibles[activa])
      else if (mostrarCrear) crear()
    } else if (e.key === 'Escape') {
      setAbierto(false)
      setTexto('')
    }
  }

  return (
    <div className="relative">
      <div className="mb-1.5 flex min-h-6 items-center">
        <label htmlFor={id} className="text-sm font-medium text-tinta">
          {etiqueta}
          {obligatorio && (
            <span className="text-peligro" title="Obligatorio">
              {' '}
              *
            </span>
          )}
        </label>
      </div>
      <div className="flex gap-2">
        <input
          id={id}
          role="combobox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          aria-activedescendant={abierto && totalItems ? `${id}-op-${activa}` : undefined}
          autoComplete="off"
          disabled={disabled}
          placeholder={etiquetaSeleccionada || placeholder}
          className={`${claseEntrada(error)} ${etiquetaSeleccionada && !texto ? 'placeholder:text-tinta' : ''}`}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setActiva(0)
            setAbierto(true)
            onBuscar?.(e.target.value)
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          onKeyDown={teclado}
        />
        {valor !== null && !obligatorio && !disabled && (
          <button
            type="button"
            className="min-h-11 rounded-lg border border-borde px-3 text-sm text-tinta-suave hover:bg-sutil"
            onClick={() => onCambio(null, null)}
            aria-label={`Quitar ${etiqueta.toLowerCase()}`}
          >
            Quitar
          </button>
        )}
      </div>
      {abierto && !disabled && (
        <ul
          id={idLista}
          role="listbox"
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-borde bg-superficie py-1 shadow-lg"
        >
          {cargando && <li className="px-3 py-2 text-sm text-tinta-suave">Buscando…</li>}
          {!cargando && visibles.length === 0 && !mostrarCrear && (
            <li className="px-3 py-2 text-sm text-tinta-suave">
              {texto.trim() ? `Nada coincide con «${texto.trim()}». Revisa cómo lo escribiste.` : 'No hay opciones para elegir.'}
            </li>
          )}
          {visibles.map((o, i) => (
            <li
              key={o.valor}
              id={`${id}-op-${i}`}
              role="option"
              aria-selected={o.valor === valor}
              className={`cursor-pointer px-3 py-2.5 ${i === activa ? 'bg-fondo' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => elegir(o)}
              onMouseEnter={() => setActiva(i)}
            >
              <span className="block">{o.etiqueta}</span>
              {o.detalle && <span className="block text-sm text-tinta-suave">{o.detalle}</span>}
            </li>
          ))}
          {mostrarCrear && (
            <li
              id={`${id}-op-${visibles.length}`}
              role="option"
              aria-selected={false}
              className={`cursor-pointer px-3 py-2.5 text-acento ${activa === visibles.length ? 'bg-fondo' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={crear}
            >
              + Crear «{texto.trim()}»
            </li>
          )}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-sm text-peligro motion-safe:animate-aparecer">
          <Icono nombre="peligro" className="mt-0.5 size-4" />
          {error}
        </p>
      )}
    </div>
  )
}
