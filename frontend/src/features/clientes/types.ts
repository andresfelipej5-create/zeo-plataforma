import type { TipoDocumento } from '../terceros/documento'

export interface Contacto {
  id: number
  cliente: number
  nombre: string
  cargo: string
  email: string
  telefono: string
  activo: boolean
}

export interface Cliente {
  id: number
  nombre: string
  razon_social: string
  tipo_documento: TipoDocumento | ''
  numero_documento: string
  digito_verificacion: string
  /** Plazo habitual de pago en días; null = plazo por defecto: 30 días (D-18). */
  dias_pago: number | null
  email: string
  telefono: string
  notas: string
  activo: boolean
  creado_en: string
  actualizado_en: string
}

export interface ClienteDetalle extends Cliente {
  contactos: Contacto[]
}

/** Lo que se envía al crear o editar. */
export type DatosCliente = Omit<Cliente, 'id' | 'creado_en' | 'actualizado_en'>
export type DatosContacto = Omit<Contacto, 'id'>

export const CLIENTE_VACIO: DatosCliente = {
  nombre: '',
  razon_social: '',
  tipo_documento: '',
  numero_documento: '',
  digito_verificacion: '',
  dias_pago: null,
  email: '',
  telefono: '',
  notas: '',
  activo: true,
}
