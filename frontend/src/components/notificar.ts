import type { Tono } from './Insignia'

export interface Notificacion {
  id: number
  mensaje: string
  tono: Tono
  /** Botón opcional dentro de la notificación («Ver», «Deshacer»). */
  accion?: { etiqueta: string; alHacer: () => void }
}

type Opciones = Partial<Pick<Notificacion, 'tono' | 'accion'>>

const MAXIMO = 3

let lista: Notificacion[] = []
let siguiente = 1
const oyentes = new Set<() => void>()

function emitir() {
  for (const o of oyentes) o()
}

/**
 * Muestra un mensaje flotante abajo a la derecha (arriba en el celular) que se va solo a los 6 s. Para contar qué
 * pasó después de guardar («Listo: …»). Los errores de un formulario van en el formulario, no aquí.
 * Se dibuja en `ZonaNotificaciones` (una sola, en el marco de la aplicación).
 */
export function notificar(mensaje: string, opciones: Opciones = {}): number {
  const id = siguiente++
  lista = [...lista, { id, mensaje, tono: opciones.tono ?? 'exito', accion: opciones.accion }].slice(-MAXIMO)
  emitir()
  return id
}

export function descartar(id: number) {
  lista = lista.filter((n) => n.id !== id)
  emitir()
}

/** Solo para pruebas: deja la lista vacía. */
export function limpiarNotificaciones() {
  lista = []
  emitir()
}

export function suscribir(oyente: () => void) {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

export function notificacionesActuales(): Notificacion[] {
  return lista
}
