import { ApiError } from './client'

/** Respuesta paginada de DRF (PageNumberPagination, 50 por página). */
export interface Paginado<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export const TAMANO_PAGINA = 50

/** Arma '?a=1&b=2' omitiendo valores vacíos. */
export function conParametros(ruta: string, parametros: Record<string, string | number | boolean | null | undefined>) {
  const busqueda = new URLSearchParams()
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined && valor !== null && valor !== '') busqueda.set(clave, String(valor))
  }
  const texto = busqueda.toString()
  return texto ? `${ruta}?${texto}` : ruta
}

export interface ErroresFormulario {
  /**
   * Primer mensaje por campo, para mostrarlo junto al campo. Los errores anidados de listas se aplanan con
   * puntos: el error de DRF {"items": {"0": {"proveedor": [...]}}} queda como campos["items.0.proveedor"].
   */
  campos: Record<string, string>
  /** Mensaje general (sin campo) para mostrar arriba del formulario. */
  general: string | null
}

function aplanar(valor: unknown, ruta: string, destino: Record<string, string>) {
  if (Array.isArray(valor)) {
    const primero = valor[0]
    if (primero && typeof primero === 'object') valor.forEach((v, i) => aplanar(v, `${ruta}.${i}`, destino))
    else if (primero !== undefined) destino[ruta] = String(primero)
  } else if (valor && typeof valor === 'object') {
    for (const [clave, interno] of Object.entries(valor as Record<string, unknown>)) {
      aplanar(interno, ruta ? `${ruta}.${clave}` : clave, destino)
    }
  } else if (valor !== undefined && valor !== null) {
    destino[ruta] = String(valor)
  }
}

/** Convierte el error de la API ({campo: [mensajes]} o {detail}) en mensajes para el formulario. */
export function erroresDeApi(error: unknown): ErroresFormulario {
  if (!(error instanceof ApiError)) {
    return { campos: {}, general: 'No se pudo conectar con el servidor. Intente de nuevo.' }
  }
  const campos: Record<string, string> = {}
  let general: string | null = null
  const datos = error.datos
  if (datos && typeof datos === 'object' && !Array.isArray(datos)) {
    aplanar(datos, '', campos)
    for (const clave of ['detail', 'non_field_errors']) {
      if (campos[clave]) {
        general = campos[clave]
        delete campos[clave]
      }
    }
  }
  if (error.status === 403) general = 'No tiene permiso para hacer esto.'
  if (!general && Object.keys(campos).length) general = 'Revise los campos marcados.'
  if (!general && !Object.keys(campos).length) general = error.message
  return { campos, general }
}
