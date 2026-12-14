import { Icono } from '../../components/Icono'
import { ESTILO_FACTURA, type EstadoFactura } from './estadoFactura'

/** Etiqueta del estado de una factura (T-64): negro, grises y bordes, siempre con texto. */
export function EtiquetaEstadoFactura({ estado }: { estado: EstadoFactura }) {
  const e = ESTILO_FACTURA[estado]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.8125rem] font-medium whitespace-nowrap ${e.clase}`}
    >
      {estado === 'VENCIDA' && <Icono nombre="alerta" className="size-3.5" />}
      {estado === 'PAGADA' && <Icono nombre="exito" className="size-3.5" />}
      {e.etiqueta}
    </span>
  )
}

/** Barrita de cuánto se ha cobrado: negro sobre gris. Decorativa: el texto de al lado dice lo mismo. */
export function BarraCobro({ porcentaje, className = '' }: { porcentaje: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`block h-1 overflow-hidden rounded-full bg-hundido ${className}`}>
      <span
        className="block h-full rounded-full bg-tinta transition-[width] duration-500 ease-salida"
        style={{ width: `${porcentaje}%` }}
      />
    </span>
  )
}
