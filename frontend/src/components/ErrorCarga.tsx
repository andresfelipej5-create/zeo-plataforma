import { mensajeDeError } from '../api/tipos'
import { Boton } from './Boton'
import { Icono } from './Icono'

interface Props {
  /** El error de TanStack Query (`error` de useQuery). */
  error: unknown
  /** Qué no se pudo cargar, en minúscula: «los clientes», «la factura». */
  que: string
  /** Normalmente `refetch` de useQuery. Sin él no se muestra el botón. */
  onReintentar?: () => unknown
  /** Sin borde ni fondo (dentro de una tabla o tarjeta). */
  incrustado?: boolean
}

/**
 * Cuando algo no se pudo cargar: qué no cargó, por qué (sin conexión, sin permiso, no existe, falla del servidor) y
 * un botón para intentar de nuevo. Es el mismo en todos los módulos (docs/UX_UI.md §5).
 */
export function ErrorCarga({ error, que, onReintentar, incrustado = false }: Props) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center px-6 py-10 text-center motion-safe:animate-aparecer ${
        incrustado ? '' : 'rounded-xl border border-peligro/25 bg-peligro-suave/40'
      }`}
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-peligro-suave text-peligro">
        <Icono nombre="alerta" className="size-6" />
      </span>
      <p className="mt-4 font-medium text-tinta">
        No se {/s$/.test(que.split(' ')[0]) ? 'pudieron' : 'pudo'} cargar {que}.
      </p>
      <p className="mt-1 max-w-md text-sm text-tinta-suave">{mensajeDeError(error)}</p>
      {onReintentar && (
        <Boton variante="secundario" icono="reintentar" className="mt-5" onClick={() => void onReintentar()}>
          Intentar de nuevo
        </Boton>
      )}
    </div>
  )
}
