/**
 * Cliente HTTP único para hablar con la API de Django.
 * - Envía la cookie de sesión (credentials: 'include').
 * - Agrega el encabezado X-CSRFToken en métodos que modifican datos.
 * - Si la llave CSRF ya no sirve (página abierta mucho tiempo), pide una nueva y reintenta una vez.
 * - Si la sesión se cerró, avisa con el evento EVENTO_SESION_CERRADA para volver a «Ingresar».
 * Todos los módulos deben usar estas funciones; no llamar fetch directamente.
 */

const BASE = '/api/v1'

/** Se emite en `window` cuando la API responde que ya no hay sesión (venció o se cerró en otra pestaña). */
export const EVENTO_SESION_CERRADA = 'zeo:sesion-cerrada'

export class ApiError extends Error {
  status: number
  datos: unknown
  constructor(status: number, datos: unknown) {
    super(typeof datos === 'object' && datos && 'detail' in datos ? String(datos.detail) : `Error ${status}`)
    this.status = status
    this.datos = datos
  }

  /** Código propio del backend (`sin_sesion`, `csrf`, `demasiados_intentos`), si lo trae. */
  get codigo(): string | null {
    const d = this.datos
    return typeof d === 'object' && d && 'codigo' in d ? String(d.codigo) : null
  }
}

function leerCookie(nombre: string): string | undefined {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(`${nombre}=`))
    ?.split('=')[1]
}

async function pedirLlaveCsrf(): Promise<void> {
  await fetch(`${BASE}/auth/csrf/`, { credentials: 'include' })
}

export async function asegurarCsrf(): Promise<void> {
  if (!leerCookie('csrftoken')) await pedirLlaveCsrf()
}

async function enviar(ruta: string, opciones: RequestInit, metodo: string): Promise<Response> {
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
  return fetch(`${BASE}${ruta}`, { ...opciones, headers, credentials: 'include' })
}

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const metodo = (opciones.method ?? 'GET').toUpperCase()
  let respuesta = await enviar(ruta, opciones, metodo)
  let datos = respuesta.status === 204 ? undefined : await respuesta.json().catch(() => null)
  let error = respuesta.ok ? null : new ApiError(respuesta.status, datos)

  if (error?.codigo === 'csrf') {
    await pedirLlaveCsrf()
    respuesta = await enviar(ruta, opciones, metodo)
    datos = respuesta.status === 204 ? undefined : await respuesta.json().catch(() => null)
    error = respuesta.ok ? null : new ApiError(respuesta.status, datos)
  }
  if (error) {
    if (error.codigo === 'sin_sesion' && !ruta.startsWith('/auth/')) {
      window.dispatchEvent(new Event(EVENTO_SESION_CERRADA))
    }
    throw error
  }
  return datos as T
}
