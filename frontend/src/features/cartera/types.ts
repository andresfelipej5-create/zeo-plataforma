import type { Tono } from '../../components/Insignia'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'

export type Lado = 'COBRAR' | 'PAGAR'
export type EstadoObligacion = 'PAGADO' | 'VENCIDO' | 'POR_VENCER' | 'AL_DIA' | 'SIN_FECHA'
export type Rango = 'AL_DIA' | '1_30' | '31_60' | '61_90' | 'MAS_90'
export type Orden = 'valor' | 'antiguedad' | 'vencimiento'

/** Por pagar: el costo de un trabajo o una factura de proveedor por un gasto de la empresa (Egresos, E10-4). */
export type Origen = 'COSTO' | 'EGRESO'

/** Una factura/cuenta de cobro (COBRAR) o lo que se debe a un proveedor (PAGAR), con el mismo formato. */
export interface Obligacion {
  lado: Lado
  /** Solo en PAGAR. Si falta, es un costo de un trabajo. */
  origen?: Origen | ''
  id: number
  empresa: CodigoEmpresa
  /** Número del documento (ZEO124, CC005) o de la cuenta del proveedor. */
  documento: string
  descripcion: string
  tercero: number
  tercero_nombre: string
  /** null en las facturas de Egresos: no son de un trabajo. */
  proyecto: number | null
  /** Referencia del trabajo; en las facturas de Egresos, su categoría. */
  proyecto_referencia: string
  fecha: string
  vencimiento: string | null
  total: string
  pagado: string
  saldo: string
  estado: EstadoObligacion
  /** >0 días de mora; 0 vence hoy; <0 días que faltan; null sin fecha. */
  dias: number | null
  rango: Rango | null
  antiguedad: number
  /** Solo costos (B-9, T-49): el Excel lo daba por pagado sin un pago que lo pruebe. No suma en lo que se debe. */
  por_confirmar?: boolean
}

export interface Totales {
  saldo: string
  total: string
  pagado: string
  vencido: string
  por_vencer: string
  al_dia: string
  sin_fecha: string
  cantidad: number
  vencidos: number
  terceros: number
  /** Solo en PAGAR: lo «por confirmar» (B-9), que va aparte. */
  por_confirmar?: string
  por_confirmar_cantidad?: number
}

export interface Edad {
  codigo: Rango
  etiqueta: string
  saldo: string
  cantidad: number
}

export interface Tercero {
  tercero: number
  nombre: string
  saldo: string
  vencido: string
  documentos: number
  dias_max: number | null
  antiguedad_max: number
  proximo_vencimiento: string | null
}

export interface LadoCartera {
  hoy: string
  dias_por_vencer: number
  totales: Totales
  edades: Edad[]
  terceros: Tercero[]
  items: Obligacion[]
}

export interface MesFlujo {
  mes: string
  facturado: string
  recaudado: string
  costos: string
  /** Dinero que salió a proveedores por costos de trabajos. */
  pagado: string
  /** Dinero que salió por egresos de la empresa (impuestos, nómina, arriendo…; E10-4). */
  egresos: string
}

/** Clave única de una obligación (un costo y una factura de Egresos pueden tener el mismo id). */
export const claveObligacion = (o: Pick<Obligacion, 'lado' | 'origen' | 'id'>) => `${o.lado}-${o.origen || 'COSTO'}-${o.id}`

export interface Alerta {
  nivel: 'peligro' | 'alerta' | 'info'
  lado: Lado | 'AMBOS'
  texto: string
  cantidad: number
  valor: string
  filtro: { estado?: EstadoObligacion; rango?: Rango }
}

export interface ResumenCartera {
  hoy: string
  dias_por_vencer: number
  cobrar: { totales: Totales; edades: Edad[]; top: Tercero[] }
  pagar: { totales: Totales; edades: Edad[]; top: Tercero[] }
  neto: string
  flujo: MesFlujo[]
  proyeccion: { dias: number; entra: string; sale: string; neto: string }
  alertas: Alerta[]
}

export interface Movimiento {
  id: number
  fecha: string
  valor: string
  retenciones: string
  cuenta: string
  referencia: string
  activo: boolean
  saldo_despues: string
}

export interface Movimientos {
  hoy: string
  lado: Lado
  obligacion: {
    documento: string
    tercero_nombre: string
    proyecto_referencia: string
    fecha: string
    vencimiento: string | null
    total: string
    saldo: string
    anulado: boolean
  }
  movimientos: Movimiento[]
}

/** Textos de cada lado: la plataforma habla igual en las dos vistas. */
export const TEXTOS_LADO: Record<
  Lado,
  { titulo: string; tercero: string; terceros: string; saldo: string; documento: string; documentos: string; pagado: string }
> = {
  COBRAR: {
    titulo: 'Por cobrar',
    tercero: 'Cliente',
    terceros: 'clientes',
    saldo: 'Le deben',
    documento: 'factura',
    documentos: 'facturas',
    pagado: 'Pagado',
  },
  PAGAR: {
    titulo: 'Por pagar',
    tercero: 'Proveedor',
    terceros: 'proveedores',
    saldo: 'Se debe',
    documento: 'cuenta',
    documentos: 'cuentas',
    pagado: 'Pagado',
  },
}

/** Estado con color + texto (nunca solo color). */
export const ESTADOS: Record<EstadoObligacion, { etiqueta: string; tono: Tono }> = {
  VENCIDO: { etiqueta: 'Vencido', tono: 'peligro' },
  POR_VENCER: { etiqueta: 'Vence pronto', tono: 'alerta' },
  AL_DIA: { etiqueta: 'Al día', tono: 'neutro' },
  SIN_FECHA: { etiqueta: 'Sin fecha', tono: 'neutro' },
  PAGADO: { etiqueta: 'Pagado', tono: 'exito' },
}

/** Color de cada rango de mora en los gráficos (los de estado van con su texto al lado). */
export const COLOR_RANGO: Record<Rango, string> = {
  AL_DIA: 'var(--color-dato-suave)',
  '1_30': 'var(--color-alerta)',
  '31_60': 'var(--color-peligro)',
  '61_90': 'var(--color-peligro)',
  MAS_90: 'var(--color-peligro)',
}

export const COLOR_LADO: Record<Lado, string> = {
  COBRAR: 'var(--color-serie-cobrar)',
  PAGAR: 'var(--color-serie-pagar)',
}

/** "Vencida hace 12 días", "Vence hoy", "Vence en 5 días", "Sin fecha acordada". */
export function textoDias(dias: number | null, estado: EstadoObligacion): string {
  if (estado === 'PAGADO') return 'Pagado'
  if (dias === null) return 'Sin fecha acordada'
  if (dias > 0) return dias === 1 ? 'Venció ayer' : `Venció hace ${dias} días`
  if (dias === 0) return 'Vence hoy'
  return dias === -1 ? 'Vence mañana' : `Vence en ${-dias} días`
}
