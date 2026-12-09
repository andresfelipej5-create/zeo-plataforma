/** Clases compartidas por los controles de formulario. */

export const ESTILO_ENTRADA =
  'w-full min-h-11 rounded-lg border bg-superficie px-3 py-2.5 text-base text-tinta shadow-tarjeta transition-[border-color,box-shadow] duration-150 placeholder:text-tinta-tenue hover:border-borde-fuerte focus:border-acento focus:outline-none focus:ring-4 focus:ring-acento/15 disabled:cursor-not-allowed disabled:bg-sutil disabled:text-tinta-suave disabled:shadow-none'

export function claseEntrada(error?: string | null) {
  return `${ESTILO_ENTRADA} ${error ? 'border-peligro focus:border-peligro focus:ring-peligro/15' : 'border-borde'}`
}
