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
  /** Cuenta de cobro con un número que ya existe (B-2): la persona confirmó que es correcto. */
  confirmar_numero_repetido?: boolean
}

/** Tipos de archivo que se aceptan al cargar facturas de la DIAN: el .zip o el .xml suelto. */
export const ACEPTA_DIAN = '.zip,.xml,application/zip,application/x-zip-compressed,text/xml,application/xml'

interface ParteDian {
  nit: string
  dv: string
  /** 31 = NIT, 13 = cédula… */
  tipo_documento: string
  nombre: string
  /** Contacto de facturación (para crear el cliente desde la factura, P-87). */
  correo: string
  telefono: string
}

/** Lo que trae el XML de la factura electrónica de la DIAN (E5-3). Estructura: `docs/DIAN_FACTURA_XML.md`. */
export interface FacturaDian {
  numero: string
  cufe: string
  /** 1 = producción, 2 = pruebas. */
  ambiente: string
  tipo_factura: string
  fecha_emision: string
  hora_emision: string
  fecha_vencimiento: string | null
  dias_pago: number | null
  forma_pago: string
  medio_pago: string
  moneda: string
  emisor: ParteDian
  cliente: ParteDian
  subtotal: string
  descuentos: string
  cargos: string
  anticipos: string
  iva: string
  porcentaje_iva: string | null
  tarifas_iva: string[]
  otros_impuestos: { codigo: string; nombre: string; valor: string }[]
  total: string | null
  a_pagar: string | null
  retenciones: { codigo: string; nombre: string; valor: string | null }[]
  lineas: { descripcion: string; cantidad: string; valor_unitario: string | null; valor: string | null }[]
  notas: string[]
  resolucion: {
    numero: string
    prefijo: string
    desde: number | null
    hasta: number | null
    vigente_desde: string | null
    vigente_hasta: string | null
  } | null
  validacion: {
    validada: boolean | null
    codigo: string
    mensaje: string
    /** Observaciones de la DIAN que no impiden la validación. */
    notificaciones: { codigo: string; mensaje: string }[]
  }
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
    /** El IVA que se guarda: el de la factura si está dentro de la tolerancia de la DIAN (P-83). */
    iva_a_registrar: string | null
    total_calculado: string | null
    /** Solo al cargar facturas (D-41): lo que falta en la plataforma y se crea al registrar. */
    crear: { cliente: { nombre: string; numero_documento: string } | null; trabajo: boolean } | null
  }
  /** Mientras haya bloqueos no se puede registrar. */
  bloqueos: string[]
  avisos: string[]
}

/** Carga masiva (T-55): cómo queda cada factura del .zip. */
/** Al registrar facturas: crear un trabajo nuevo con el valor de la factura (D-41). */
export const TRABAJO_NUEVO = 'nuevo'

/** El trabajo elegido para una factura: uno existente (id) o uno nuevo. */
export type Eleccion = number | typeof TRABAJO_NUEVO

export type EstadoLote = 'LISTA' | 'ELEGIR' | 'YA_REGISTRADA' | 'BLOQUEADA' | 'ERROR'

/** Una factura del lote: si se pudo leer trae lo mismo que `LecturaDian`; si no, solo `error`. */
export type FilaLote =
  | ({
      clave: string
      archivo: string
      estado: Exclude<EstadoLote, 'ERROR'>
      error: null
      /** Un solo trabajo al que le falta justo el valor de la factura. */
      proyecto_sugerido: Eleccion | null
    } & LecturaDian)
  | { clave: string; archivo: string; estado: 'ERROR'; error: string }

/** Respuesta de `/documentos-cobro/leer-dian-lote/`: no guarda nada. */
export interface LecturaLote {
  filas: FilaLote[]
  /** PDF y otros archivos del .zip que no son facturas. */
  ignorados: string[]
  resumen: Record<EstadoLote, number>
}

export interface ResultadoLote {
  clave: string
  archivo: string
  numero: string
  estado: 'REGISTRADA' | 'ERROR'
  mensaje: string
  documento: number | null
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
  /** Documento pagado, o null si se cobró el trabajo sin documento (efectivo o canje, T-48). */
  documento: number | null
  documento_numero: string
  proyecto: number | null
  proyecto_referencia: string
  valor_aplicado: string
  retencion_fuente: string
  retencion_ica: string
  otras_deducciones: string
}

/** Cómo entró el pago (B-3): al banco (con cuenta), en efectivo o como canje (no es dinero). */
export type MedioRecaudo = 'BANCO' | 'EFECTIVO' | 'CANJE'

export const MEDIOS_RECAUDO: { valor: MedioRecaudo; etiqueta: string }[] = [
  { valor: 'BANCO', etiqueta: 'Transferencia o consignación' },
  { valor: 'EFECTIVO', etiqueta: 'Efectivo' },
  { valor: 'CANJE', etiqueta: 'Canje (pagó con algo distinto de dinero)' },
]

/** Dinero que entró de un cliente, aplicado a sus documentos o a trabajos sin documento. */
export interface Recaudo {
  id: number
  empresa_codigo: CodigoEmpresa
  cliente: number
  cliente_nombre: string
  fecha: string
  valor_recibido: string
  medio: MedioRecaudo
  medio_nombre: string
  cuenta: number | null
  cuenta_nombre: string
  referencia: string
  notas: string
  activo: boolean
  aplicaciones: AplicacionRecaudo[]
  creado_en: string
}

/** Trabajo de un cliente sin factura ni cuenta de cobro, con algo por cobrar (T-48). */
export interface TrabajoSinDocumento {
  id: number
  empresa_codigo: CodigoEmpresa
  referencia: string
  descripcion: string
  anio: number
  mes: number
  estado: string
  valor_neto: string
  cobrado: string
  saldo: string
}

export type AplicacionNueva =
  | {
      documento: number
      valor_aplicado: string
      retencion_fuente: string
      retencion_ica: string
      otras_deducciones: string
    }
  | { proyecto: number; valor_aplicado: string }

export interface DatosRecaudo {
  cliente: number
  fecha: string
  medio: MedioRecaudo
  cuenta: number | null
  referencia: string
  notas: string
  aplicaciones: AplicacionNueva[]
}