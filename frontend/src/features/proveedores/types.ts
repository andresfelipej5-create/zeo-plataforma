import type { TipoDocumento } from '../terceros/documento'

export type CondicionPago = 'DIAS_CREDITO' | 'MENSUAL' | 'CONTRA_PAGO_CLIENTE'

export const CONDICIONES_PAGO: { valor: CondicionPago; etiqueta: string }[] = [
  { valor: 'DIAS_CREDITO', etiqueta: 'A días de crédito' },
  { valor: 'MENSUAL', etiqueta: 'Pago mensual' },
  { valor: 'CONTRA_PAGO_CLIENTE', etiqueta: 'Cuando el cliente pague' },
]

export function textoCondicion(c: CondicionPago | ''): string {
  return CONDICIONES_PAGO.find((o) => o.valor === c)?.etiqueta ?? '—'
}

/** Proveedor SIN datos sensibles (banco, cédula escaneada…): esos tienen endpoint propio (P-22). */
export interface Proveedor {
  id: number
  nombre: string
  tipo_documento: TipoDocumento | ''
  numero_documento: string
  digito_verificacion: string
  condicion_pago: CondicionPago | ''
  /** Días de crédito: se ingresan a mano (acordado en la reunión, D-04). */
  dias_credito: number | null
  categorias: number[]
  categorias_nombres: string[]
  notas: string
  activo: boolean
  creado_en: string
  actualizado_en: string
}

export type DatosProveedor = Omit<Proveedor, 'id' | 'creado_en' | 'actualizado_en' | 'categorias_nombres'>

export const PROVEEDOR_VACIO: DatosProveedor = {
  nombre: '',
  tipo_documento: '',
  numero_documento: '',
  digito_verificacion: '',
  condicion_pago: '',
  dias_credito: null,
  categorias: [],
  notas: '',
  activo: true,
}
