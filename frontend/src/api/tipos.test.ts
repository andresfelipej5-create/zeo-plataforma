import { ApiError } from './client'
import { conParametros, erroresDeApi } from './tipos'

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
    expect(erroresDeApi(new TypeError('fetch')).general).toMatch(/conectar/)
  })
})

describe('conParametros', () => {
  it('omite los vacíos', () => {
    expect(conParametros('/x/', { a: 1, b: '', c: null, d: 'z' })).toBe('/x/?a=1&d=z')
  })
})
