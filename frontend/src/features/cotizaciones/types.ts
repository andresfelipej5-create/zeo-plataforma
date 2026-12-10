import type { Tono } from '../../components/Insignia'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'

export type EstadoCotizacion = 'BORRADOR' | 'ENVIADA' | 'APROBADA' | 'RECHAZADA' | 'ANULADA' | 'REEMPLAZADA'
export type Fuente = '' | 'PROPIO' | 'PROVEEDOR'
export type AccionCotizacion = 'enviar' | 'aprobar' | 'rechazar' | 'anular'

export const ESTADOS: Record<EstadoCotizacion, { etiqueta: string; tono: Tono }> = {
  BORRADOR: { etiqueta: 'Borrador', tono: 'neutro' },
  ENVIADA: { etiqueta: 'Enviada', tono: 'acento' },
  APROBADA: { etiqueta: 'Aprobada', tono: 'exito' },
  RECHAZADA: { etiqueta: 'Rechazada', tono: 'peligro' },
  ANULADA: { etiqueta: 'Anulada', tono: 'neutro' },
  REEMPLAZADA: { etiqueta: 'Reemplazada', tono: 'neutro' },
}

/** Acciones posibles según el estado (igual que TRANSICIONES en backend/apps/cotizaciones/services.py). */
export const ACCIONES_POR_ESTADO: Record<EstadoCotizacion, AccionCotizacion[]> = {
  BORRADOR: ['enviar', 'aprobar', 'rechazar', 'anular'],
  ENVIADA: ['aprobar', 'rechazar', 'anular'],
  APROBADA: [],
  RECHAZADA: ['anular'],
  ANULADA: [],
  REEMPLAZADA: [],
}

export const FUENTES: { valor: Fuente; etiqueta: string }[] = [
  { valor: 'PROPIO', etiqueta: 'ZËO (equipo o persona propia)' },
  { valor: 'PROVEEDOR', etiqueta: 'Un proveedor (hay que pagarle)' },
]

export interface ItemCotizacion {
  id?: number
  categoria: number | null
  categoria_nombre?: string
  descripcion: string
  /** Números como texto decimal ("1", "2.5"): nunca float para dinero. */
  cantidad: string
  dias: string
  dias_viaje: string
  valor_unitario: string
  valor_total?: string
  fuente: Fuente
  proveedor: number | null
  proveedor_nombre?: string
  costo_unitario_estimado: string | null
  notas: string
}

/** Ítem del editor con una clave local estable para React (los ítems no tienen id hasta guardarse). */
export interface FilaItem extends ItemCotizacion {
  clave: string
}

export interface ResumenCostos {
  costo_estimado: string
  margen_esperado: string
  items_sin_costo: number
}

export interface Cotizacion {
  id: number
  empresa: CodigoEmpresa
  empresa_nombre: string
  numero: string
  fecha: string
  cliente: number
  cliente_nombre: string
  contacto: number | null
  contacto_nombre: string
  referencia: string
  trabajo: string
  territorio: string
  tiempo: string
  medios: string
  concepto_general: string
  estado: EstadoCotizacion
  estado_nombre: string
  version: number
  /** Cotización aprobada que esta versión ajusta (D-32). */
  version_anterior: number | null
  /** Todas las versiones (de la primera a la última); vacío si solo hay una. */
  versiones: VersionCotizacion[]
  validez_dias: number
  plazo_pago_dias: number
  sumar_retenciones: boolean
  pct_iva: string
  pct_rte_fte: string
  pct_rte_ica: string
  subtotal: string
  valor_rte_fte: string
  valor_rte_ica: string
  total_antes_iva: string
  valor_iva: string
  total: string
  fecha_aprobacion: string | null
  /** Id del proyecto que se creó al aprobarla (null si no está aprobada). */
  proyecto: number | null
  condiciones: string
  notas: string
  items: ItemCotizacion[]
  resumen_costos: ResumenCostos
  /** Datos para el documento que se entrega al cliente. */
  documento: DatosDocumento
  creado_en: string
  actualizado_en: string
}

export interface VersionCotizacion {
  id: number
  numero: string
  version: number
  estado: EstadoCotizacion
  estado_nombre: string
  total_antes_iva: string
  fecha: string
}

export interface DatosDocumento {
  empresa_documento: string
  empresa_persona_natural: boolean
  cliente_razon_social: string
  cliente_documento: string
  contacto_cargo: string
  contacto_email: string
  contacto_telefono: string
}

/** Respuesta de GET /cotizaciones/resumen/ (con los mismos filtros de la lista, sin estado). */
export interface ResumenHistorial {
  por_estado: Record<EstadoCotizacion, { cantidad: number; valor: string }>
  total_cantidad: number
  valor_cotizado: string
  valor_aprobado: string
  /** Aprobadas ÷ (aprobadas + rechazadas), en %; null si aún no hay respuestas. */
  tasa_aprobacion: number | null
}

export interface CotizacionFila {
  id: number
  numero: string
  fecha: string
  empresa: number
  empresa_codigo: CodigoEmpresa
  cliente: number
  cliente_nombre: string
  referencia: string
  trabajo: string
  estado: EstadoCotizacion
  estado_nombre: string
  total_antes_iva: string
  total: string
}

/** Encabezado editable de la cotización. */
export interface EncabezadoCotizacion {
  empresa: CodigoEmpresa
  fecha: string
  cliente: number | null
  contacto: number | null
  referencia: string
  trabajo: string
  territorio: string
  tiempo: string
  medios: string
  concepto_general: string
  validez_dias: string
  plazo_pago_dias: string
  sumar_retenciones: boolean
  condiciones: string
  notas: string
}

/** Respuesta de POST /cotizaciones/vista-previa/ (mismo cálculo que al guardar). */
export interface VistaPrevia extends ResumenCostos {
  pct_iva: string
  pct_rte_fte: string
  pct_rte_ica: string
  subtotal: string
  valor_rte_fte: string
  valor_rte_ica: string
  total_antes_iva: string
  valor_iva: string
  total: string
  totales_items: string[]
}

export const ITEM_VACIO: ItemCotizacion = {
  categoria: null,
  descripcion: '',
  cantidad: '1',
  dias: '1',
  dias_viaje: '0',
  valor_unitario: '',
  fuente: '',
  proveedor: null,
  costo_unitario_estimado: null,
  notas: '',
}
