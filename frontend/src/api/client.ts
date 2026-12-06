/**
 * Cliente HTTP único para hablar con la API de Django.
 * - Envía la cookie de sesión (credentials: 'include').
 * - Agrega el encabezado X-CSRFToken en métodos que modifican datos.
 * Todos los módulos deben usar estas funciones; no llamar fetch directamente.
 */

const BASE = '/api/v1'

export class ApiError extends Error {
  status: number
  datos: unknown
  constructor(status: number, datos: unknown) {
    super(typeof datos === 'object' && datos && 'detail' in datos ? String(datos.detail) : `Error ${status}`)
    this.status = status
    this.datos = datos
  }
}

function leerCookie(nombre: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${nombre}=`))
    ?.split('=')[1]
}

export async function asegurarCsrf(): Promise<void> {
  if (!leerCookie('csrftoken')) {
    await fetch(`${BASE}/auth/csrf/`, { credentials: 'include' })
  }
}

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const metodo = (opciones.method ?? 'GET').toUpperCase()
  const headers = new Headers(opciones.headers)
  headers.set('Accept', 'application/json')
  if (opciones.body && !(opciones.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(metodo)) {
    await asegurarCsrf()
    const token = leerCookie('csrftoken')
    if (token) headers.set('X-CSRFToken', token)
  }
  const respuesta = await fetch(`${BASE}${ruta}`, { ...opciones, headers, credentials: 'include' })
  if (respuesta.status === 204) return undefined as T
  const datos = await respuesta.json().catch(() => null)
  if (!respuesta.ok) throw new ApiError(respuesta.status, datos)
  return datos as T
}
