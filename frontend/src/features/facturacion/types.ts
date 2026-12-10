import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type { EstadoObligacion, Rango } from '../cartera/types'

/** Factura electrónica (ZËO) o cuenta de cobro (JB). IVA, total, vencimiento y retenciones los calcula el servidor. */
export interface Documento {
  id: number
  empresa_codigo: CodigoEmpresa
  proyecto: number
  proyecto_referencia: string
  proyecto_descripcion: string
  cliente: number
  cliente_nombre: string
  tipo: 'FACTURA' | 'CUENTA_COBRO'
  tipo_nombre: string
  numero: string
  estado: 'EMITIDO' | 'ANULADO'
  estado_nombre: string
  fecha_emision: string
  dias_pago: number
  fecha_vencimiento: string
  subtotal: string
  valor_iva: string
  total: string
  rte_fte_esperada: string
  rte_ica_esperada: string
  /** Parte del subtotal de cada trabajo (D-26). Siempre trae al menos la fila del trabajo principal. */
  reparto: RepartoDocumento[]
  cufe: string
  notas: string
  creado_en: string
}

export interface RepartoDocumento {
  proyecto: number
  proyecto_referencia: string
  proyecto_descripcion: string
  valor: string
}

/** Lo que el documento factura a un trabajo (antes de IVA): su fila del reparto, o todo si no hay reparto. */
export function facturadoAlTrabajo(documento: Pick<Documento, 'reparto' | 'subtotal'>, proyecto: number): string {
  if (!documento.reparto?.length) return documento.subtotal
  return documento.reparto.find((r) => r.proyecto === proyecto)?.valor ?? '0.00'
}

export interface Sugerencia {
  saldo: string
  valor_aplicado: string
  retencion_fuente: string
  retencion_ica: string
}

export interface PagoDeDocumento {
  id: number
  recaudo: number
  fecha: string
  cuenta_nombre: string
  referencia: string
  activo: boolean
  valor_aplicado: string
  retencion_fuente: string
  retencion_ica: string
  otras_deducciones: string
}

/** Documento con su saldo (cartera por cobrar). */
export interface CuentaPorCobrar extends Documento {
  recibido: string
  retenido: string
  saldo: string
  estado_pago: EstadoObligacion | 'ANULADO'
  dias: number
  rango: Rango | null
  sugerencia: Sugerencia | null
  /** Solo en el detalle. */
  pagos?: PagoDeDocumento[]
}

export interface DatosDocumento {
  proyecto: number
  numero: string
  fecha_emision: string
  /** Sin reparto: el valor antes de IVA. Con reparto lo calcula el servidor (suma). */
  subtotal?: string
  /** Si cubre varios trabajos del mismo cliente (D-26), incluido el principal. */
  reparto?: { proyecto: number; valor: string }[]
  dias_pago: number | null
  notas: string
  /** Si viene del .zip de la DIAN (E5-3): el servidor revisa que el IVA y el total cuadren. */
  cufe?: string
  iva_dian?: string
  total_dian?: string
}

/** Lo que trae el XML de la factura electrónica de la DIAN (E5-3). */
export interface FacturaDian {
  numero: string
  cufe: string
  fecha_emision: string
  hora_emision: string
  fecha_vencimiento: string | null
  dias_pago: number | null
  moneda: string
  emisor: { nit: string; dv: string; nombre: string }
  cliente: { nit: string; dv: string; nombre: string }
  subtotal: string
  descuentos: string
  iva: string
  porcentaje_iva: string | null
  total: string | null
  a_pagar: string | null
  retenciones: { codigo: string; nombre: string; valor: string | null }[]
  lineas: { descripcion: string; cantidad: string; valor_unitario: string | null; valor: string | null }[]
  notas: string[]
  validacion: { validada: boolean | null; codigo: string; mensaje: string }
  archivo_xml: string
  archivo_pdf: string
}

export interface ProyectoSugerido {
  id: number
  nombre: string
  referencia: string
  fecha_inicio: string | null
  valor_neto: string
  facturado: string
  por_facturar: string
  /** Le falta por facturar justo el valor de la factura. */
  coincide: boolean
}

/** Respuesta de `/documentos-cobro/leer-dian/`: no guarda nada. */
export interface LecturaDian {
  factura: FacturaDian
  plataforma: {
    empresa: CodigoEmpresa | null
    cliente: { id: number; nombre: string } | null
    proyectos: ProyectoSugerido[]
    numero: string
    ya_registrada: { id: number; numero: string } | null
    iva_calculado: string | null
    total_calculado: string | null
  }
  /** Mientras haya bloqueos no se puede registrar. */
  bloqueos: string[]
  avisos: string[]
}

export interface CalculoDocumento {
  tipo: Documento['tipo']
  tipo_nombre: string
  valor_iva: string
  total: string
  dias_pago: number
  plazo_por_defecto: boolean
  fecha_vencimiento: string
  rte_fte_esperada: string
  rte_ica_esperada: string
}

export interface AplicacionRecaudo {
  id: number
  documento: number
  documento_numero: string
  proyecto_referencia: string
  valor_aplicado: string
  retencion_fuente: string
  retencion_ica: string
  otras_deducciones: string
}

/** Dinero que entró de un cliente, aplicado a sus documentos. */
export interface Recaudo {
  id: number
  empresa_codigo: CodigoEmpresa
  cliente: number
  cliente_nombre: string
  fecha: string
  valor_recibido: string
  cuenta: number
  cuenta_nombre: string
  referencia: string
  notas: string
  activo: boolean
  aplicaciones: AplicacionRecaudo[]
  creado_en: string
}

export interface DatosRecaudo {
  cliente: number
  fecha: string
  cuenta: number
  referencia: string
  notas: string
  aplicaciones: {
    documento: number
    valor_aplicado: string
    retencion_fuente: string
    retencion_ica: string
    otras_deducciones: string
  }[]
}
