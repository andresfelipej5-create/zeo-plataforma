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

export const SIN_CONEXION = 'No hay conexión con la plataforma. Revisa el internet e intenta de nuevo.'
export const FALLA_SERVIDOR =
  'Algo falló en la plataforma y no se guardó nada. Intenta de nuevo en un momento; si sigue pasando, avisa a soporte.'
export const SIN_PERMISO = 'Tu usuario no tiene permiso para hacer esto. Si lo necesitas, pídeselo al administrador.'
export const NO_EXISTE = 'No se encontró. Puede que lo hayan anulado o que el enlace esté incompleto.'

/** El 403 genérico de DRF se cambia por uno que dice qué hacer; uno propio («Solo el Administrador…») se respeta. */
function permisoConMotivo(detalle: string): string {
  return detalle && !detalle.startsWith('Usted no tiene permiso') && !detalle.startsWith('Error ') ? detalle : SIN_PERMISO
}

/**
 * Mensaje sencillo para cuando algo no se pudo cargar o guardar: dice qué pasó y qué hacer, según el tipo de error.
 */
export function mensajeDeError(error: unknown): string {
  if (!(error instanceof ApiError)) return SIN_CONEXION
  if (error.status >= 500) return FALLA_SERVIDOR
  if (error.codigo) return error.message
  if (error.status === 403) return permisoConMotivo(error.message)
  if (error.status === 404) return NO_EXISTE
  return error.message
}

/** Convierte el error de la API ({campo: [mensajes]} o {detail}) en mensajes para el formulario. */
export function erroresDeApi(error: unknown): ErroresFormulario {
  if (!(error instanceof ApiError)) {
    return { campos: {}, general: SIN_CONEXION }
  }
  if (error.status >= 500 || error.codigo) {
    return { campos: {}, general: mensajeDeError(error) }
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
  if (error.status === 403) general = permisoConMotivo(general ?? '')
  if (error.status === 404) general = NO_EXISTE
  if (!general && Object.keys(campos).length) general = 'Revisa los campos marcados.'
  if (!general && !Object.keys(campos).length) general = error.message
  return { campos, general }
}
