import { Link } from 'react-router'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { formatoFecha } from '../../lib/formato'
import type { AccionCotizacion, Cotizacion, EstadoCotizacion } from './types'

interface Props {
  cotizacion: Cotizacion
  /** Acciones que el usuario puede hacer ahora (según estado y permisos). */
  acciones: AccionCotizacion[]
  onAccion: (accion: AccionCotizacion) => void
  onImprimir: () => void
  onDuplicar?: () => void
  /** Crear una nueva versión de una aprobada (D-32). */
  onAjustar?: () => void
  /** Hay cambios sin guardar: primero se guarda. */
  bloqueado: boolean
  ocupado: boolean
}

const FASES = [
  { clave: 'BORRADOR', titulo: 'Preparar' },
  { clave: 'ENVIADA', titulo: 'Enviar al cliente' },
  { clave: 'RESPUESTA', titulo: 'Respuesta del cliente' },
] as const

function faseActual(estado: EstadoCotizacion): number {
  if (estado === 'BORRADOR') return 0
  if (estado === 'ENVIADA') return 1
  return 2
}

/** Línea de fases (preparar → enviar → respuesta) y el siguiente paso, con botones grandes y claros. */
export function FasesCotizacion({
  cotizacion,
  acciones,
  onAccion,
  onImprimir,
  onDuplicar,
  onAjustar,
  bloqueado,
  ocupado,
}: Props) {
  const { estado } = cotizacion
  const actual = faseActual(estado)
  const puede = (a: AccionCotizacion) => acciones.includes(a)
  const deshabilitado = bloqueado || ocupado
  const ayudaBloqueo = bloqueado ? 'Primero guarda los cambios.' : undefined

  const textoRespuesta =
    estado === 'APROBADA' ? 'Aprobada' : estado === 'RECHAZADA' ? 'Rechazada' : 'Respuesta del cliente'

  return (
    <section aria-label="Estado de la cotización" className="mb-6 rounded-xl border border-borde bg-superficie p-5">
      {estado !== 'ANULADA' && estado !== 'REEMPLAZADA' && (
        <ol className="mb-5 flex items-center gap-2 text-sm">
          {FASES.map((f, i) => {
            const hecha = i < actual || (i === 2 && actual === 2)
            const activa = i === actual
            const color =
              i === 2 && estado === 'RECHAZADA'
                ? 'bg-peligro text-sobre-color'
                : hecha
                  ? 'bg-exito text-sobre-color'
                  : activa
                    ? 'bg-acento text-sobre-color'
                    : 'bg-fondo text-tinta-suave'
            return (
              <li key={f.clave} className="flex flex-1 items-center gap-2" aria-current={activa ? 'step' : undefined}>
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${color}`}>
                  {i === 2 && estado === 'RECHAZADA' ? (
                    <Icono nombre="rechazar" className="size-4" />
                  ) : hecha ? (
                    <Icono nombre="aprobar" className="size-4" />
                  ) : (
                    i + 1
                  )}
                </span>
                <span className={activa || hecha ? 'font-medium' : 'text-tinta-suave'}>
                  {i === 2 ? textoRespuesta : f.titulo}
                </span>
                {i < FASES.length - 1 && <span className="mx-1 h-px flex-1 bg-borde" aria-hidden="true" />}
              </li>
            )
          })}
        </ol>
      )}

      {estado === 'BORRADOR' && (
        <div className="space-y-3">
          <p className="text-tinta">
            <strong>Siguiente paso:</strong> cuando esté lista, imprímela o guárdala en PDF, envíasela al cliente y
            márcala como enviada.
          </p>
          <div className="flex flex-wrap gap-3">
            <Boton variante="secundario" onClick={onImprimir} disabled={bloqueado} title={ayudaBloqueo}>
              <Icono nombre="imprimir" className="size-4" />
              Ver e imprimir
            </Boton>
            {puede('enviar') && (
              <Boton onClick={() => onAccion('enviar')} disabled={deshabilitado} title={ayudaBloqueo}>
                <Icono nombre="enviar" className="size-4" />
                Ya la envié al cliente
              </Boton>
            )}
          </div>
          {bloqueado && <p className="text-sm text-alerta">Tienes cambios sin guardar: guárdalos primero.</p>}
        </div>
      )}

      {estado === 'ENVIADA' && (
        <div className="space-y-3">
          <p className="flex items-center gap-1 text-lg font-medium">
            ¿Qué respondió el cliente?
            <Ayuda sobre="Si el cliente pide cambios">
              Si el cliente pide cambios, usa «Duplicar»: se crea una copia en borrador para corregirla y reenviarla.
            </Ayuda>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {puede('aprobar') && (
              <button
                type="button"
                disabled={deshabilitado}
                onClick={() => onAccion('aprobar')}
                className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-exito bg-exito/5 px-4 text-lg font-medium text-exito transition-colors hover:bg-exito hover:text-sobre-color disabled:opacity-50"
              >
                <Icono nombre="aprobar" />
                La aprobó
              </button>
            )}
            {puede('rechazar') && (
              <button
                type="button"
                disabled={deshabilitado}
                onClick={() => onAccion('rechazar')}
                className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-peligro bg-peligro/5 px-4 text-lg font-medium text-peligro transition-colors hover:bg-peligro hover:text-sobre-color disabled:opacity-50"
              >
                <Icono nombre="rechazar" />
                La rechazó
              </button>
            )}
          </div>
        </div>
      )}

      {estado === 'APROBADA' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-tinta">
              <strong className="text-exito">Aprobada</strong>
              {cotizacion.fecha_aprobacion ? ` el ${formatoFecha(cotizacion.fecha_aprobacion)}` : ''}.{' '}
              {cotizacion.proyecto
                ? 'Ya se creó su proyecto: ahí se agendan los días del trabajo.'
                : 'Esta cotización no tiene proyecto.'}
            </p>
            <div className="flex flex-wrap gap-3">
              {onAjustar && (
                <span className="inline-flex items-center gap-1">
                  <Boton variante="secundario" onClick={onAjustar} disabled={ocupado}>
                    <Icono nombre="copiar" className="size-4" />
                    Ajustar (nueva versión)
                  </Boton>
                  <Ayuda sobre="Ajustar (nueva versión)">
                    ¿El cliente cambió algo después de aprobar (más días, otro ítem)? «Ajustar» crea la versión siguiente
                    en borrador. Cuando el cliente la apruebe, reemplaza a esta y el proyecto toma el valor nuevo.
                  </Ayuda>
                </span>
              )}
              {cotizacion.proyecto && (
                <Link
                  to={`/proyectos/${cotizacion.proyecto}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-acento px-5 font-medium text-sobre-acento shadow-tarjeta transition-colors hover:bg-acento-hover"
                >
                  <Icono nombre="proyectos" className="size-4" />
                  Ver el proyecto
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {estado === 'REEMPLAZADA' && (
        <p className="text-tinta-suave">
          Esta versión fue <strong>reemplazada</strong> por una más nueva (mira «Versiones»). Se conserva en el
          historial y no cuenta en los totales.
        </p>
      )}

      {estado === 'RECHAZADA' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-tinta">
            El cliente <strong className="text-peligro">la rechazó</strong>. Queda guardada en el historial. Si quieres
            hacer una nueva propuesta, duplícala y ajusta los valores.
          </p>
          {onDuplicar && (
            <Boton variante="secundario" onClick={onDuplicar} disabled={ocupado}>
              <Icono nombre="copiar" className="size-4" />
              Hacer nueva propuesta
            </Boton>
          )}
        </div>
      )}

      {estado === 'ANULADA' && (
        <p className="text-tinta-suave">
          Esta cotización está <strong>anulada</strong>: no cuenta en los totales. Se conserva en el historial.
        </p>
      )}
    </section>
  )
}
