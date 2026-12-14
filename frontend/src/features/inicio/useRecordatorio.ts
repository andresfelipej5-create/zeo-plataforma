import { useSyncExternalStore } from 'react'
import { usePermiso } from '../auth/AuthContext'
import { parametroEmpresa, useEmpresa } from '../empresa/EmpresaContext'
import { useAgenda } from '../proyectos/api'
import { resumirAgenda } from './mensajes'

/** Fecha ('AAAA-MM-DD') del último recordatorio que la persona ya vio. */
export const CLAVE_RECORDATORIO = 'zeo.recordatorio.visto'
const EVENTO = 'zeo-recordatorio'

function leerVisto(): string {
  try {
    return localStorage.getItem(CLAVE_RECORDATORIO) ?? ''
  } catch {
    return ''
  }
}

/** Todos los que muestran el recordatorio (campana, aviso, «Su día») se enteran cuando se marca visto. */
function suscribir(avisar: () => void) {
  window.addEventListener(EVENTO, avisar)
  window.addEventListener('storage', avisar)
  return () => {
    window.removeEventListener(EVENTO, avisar)
    window.removeEventListener('storage', avisar)
  }
}

function guardarVisto(fecha: string) {
  try {
    localStorage.setItem(CLAVE_RECORDATORIO, fecha)
  } catch {
    // Sin almacenamiento (modo privado): no se recuerda; el aviso volverá a salir.
  }
  window.dispatchEvent(new Event(EVENTO))
}

/**
 * Recordatorio diario (T-34): la agenda de hoy y si ya se vio. Cuando cambia el día (la agenda se refresca sola),
 * el recordatorio vuelve a aparecer.
 */
export function useRecordatorio() {
  const permitido = usePermiso('proyectos.view_programacion')
  const { empresa } = useEmpresa()
  const { data: agenda, isPending, isError, error: errorCarga, refetch } = useAgenda(parametroEmpresa(empresa).empresa, permitido)
  const visto = useSyncExternalStore(suscribir, leerVisto)

  return {
    permitido,
    agenda,
    cargando: permitido && isPending,
    error: isError,
    errorCarga,
    reintentar: refetch,
    resumen: agenda ? resumirAgenda(agenda) : null,
    pendiente: Boolean(agenda) && visto !== agenda?.hoy,
    marcarVisto: () => {
      if (agenda && visto !== agenda.hoy) guardarVisto(agenda.hoy)
    },
  }
}
