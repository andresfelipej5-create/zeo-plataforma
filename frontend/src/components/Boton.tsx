import type { ButtonHTMLAttributes, Ref } from 'react'
import { Icono, type NombreIcono } from './Icono'

type Variante = 'principal' | 'secundario' | 'fantasma' | 'peligro' | 'enlace'
type Tamano = 'md' | 'sm'

const ESTILOS: Record<Variante, string> = {
  principal:
    'bg-acento text-sobre-acento shadow-tarjeta hover:bg-acento-hover hover:shadow-elevada active:shadow-tarjeta',
  secundario:
    'border border-borde bg-superficie text-tinta shadow-tarjeta hover:border-borde-fuerte hover:bg-sutil',
  fantasma: 'text-tinta-suave hover:bg-hundido hover:text-tinta',
  peligro: 'bg-peligro text-sobre-color shadow-tarjeta hover:brightness-95',
  enlace: 'text-acento underline-offset-4 hover:underline',
}

const TAMANOS: Record<Tamano, string> = {
  md: 'min-h-11 px-5 text-base',
  sm: 'min-h-9 px-3 text-sm',
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: Variante
  /** `sm` solo en barras densas; el normal mide 44 px (UX_UI.md §3). */
  tamano?: Tamano
  /** Icono a la izquierda del texto. */
  icono?: NombreIcono
  /** Muestra el indicador de carga y deshabilita el botón. */
  cargando?: boolean
  /** Qué está pasando mientras carga («Guardando…», «Leyendo el archivo…»). */
  textoCargando?: string
  ref?: Ref<HTMLButtonElement>
}

/** Botón de la plataforma: una acción principal por pantalla (índigo), el resto secundario o fantasma. */
export function Boton({
  variante = 'principal',
  tamano = 'md',
  icono,
  cargando = false,
  textoCargando = 'Guardando…',
  type = 'button',
  className = '',
  disabled,
  children,
  ...resto
}: Props) {
  const forma = variante === 'enlace' ? 'min-h-11 px-1 text-base' : `rounded-lg font-medium ${TAMANOS[tamano]}`
  const tamanoIcono = tamano === 'sm' ? 'size-4' : 'size-[1.125rem]'
  return (
    <button
      type={type}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={`${forma} ${ESTILOS[variante]} inline-flex select-none items-center justify-center gap-2 transition-[background-color,border-color,color,box-shadow,transform,filter] duration-150 ease-out motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none disabled:active:scale-100 ${className}`}
      {...resto}
    >
      {cargando ? (
        <>
          <Icono nombre="cargando" className={`${tamanoIcono} motion-safe:animate-spin`} />
          {textoCargando}
        </>
      ) : (
        <>
          {icono && <Icono nombre={icono} className={tamanoIcono} />}
          {children}
        </>
      )}
    </button>
  )
}
