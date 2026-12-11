import { ApiError } from './client'
import { conParametros, erroresDeApi, FALLA_SERVIDOR, mensajeDeError, NO_EXISTE, SIN_PERMISO } from './tipos'

describe('erroresDeApi', () => {
  it('toma el primer mensaje de cada campo', () => {
    const r = erroresDeApi(new ApiError(400, { nombre: ['Ya existe.', 'Otro'] }))
    expect(r.campos).toEqual({ nombre: 'Ya existe.' })
    expect(r.general).toBe('Revise los campos marcados.')
  })

  it('aplana los errores de ítems que DRF indexa por posición', () => {
    const r = erroresDeApi(new ApiError(400, { items: { '1': { proveedor: ['Elija el proveedor.'] } } }))
    expect(r.campos).toEqual({ 'items.1.proveedor': 'Elija el proveedor.' })
  })

  it('usa detail como mensaje general', () => {
    const r = erroresDeApi(new ApiError(400, { detail: ['Solo se puede editar en borrador.'] }))
    expect(r.general).toBe('Solo se puede editar en borrador.')
    expect(r.campos).toEqual({})
  })

  it('error sin respuesta del servidor', () => {
    expect(erroresDeApi(new TypeError('fetch')).general).toMatch(/conexión/)
  })

  it('un error del servidor no muestra códigos técnicos', () => {
    expect(erroresDeApi(new ApiError(500, null)).general).toBe(FALLA_SERVIDOR)
    expect(mensajeDeError(new ApiError(502, null))).toBe(FALLA_SERVIDOR)
  })

  it('sin permiso: el genérico dice qué hacer y uno propio se respeta', () => {
    expect(erroresDeApi(new ApiError(403, { detail: 'Usted no tiene permiso para realizar esta acción.' })).general).toBe(
      SIN_PERMISO,
    )
    expect(erroresDeApi(new ApiError(403, { detail: 'Solo el Administrador puede anular pagos.' })).general).toBe(
      'Solo el Administrador puede anular pagos.',
    )
    expect(mensajeDeError(new ApiError(403, null))).toBe(SIN_PERMISO)
  })

  it('no encontrado y códigos propios del backend', () => {
    expect(mensajeDeError(new ApiError(404, { detail: 'No encontrado.' }))).toBe(NO_EXISTE)
    const sesion = new ApiError(403, { detail: 'Su sesión se cerró.', codigo: 'sin_sesion' })
    expect(sesion.codigo).toBe('sin_sesion')
    expect(erroresDeApi(sesion).general).toBe('Su sesión se cerró.')
  })
})

describe('conParametros', () => {
  it('omite los vacíos', () => {
    expect(conParametros('/x/', { a: 1, b: '', c: null, d: 'z' })).toBe('/x/?a=1&d=z')
  })
})
