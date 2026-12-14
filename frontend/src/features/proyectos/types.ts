import type { Tono } from '../../components/Insignia'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'

export type EstadoProyecto = 'PROGRAMADO' | 'EN_CURSO' | 'REALIZADO' | 'CANCELADO'

export const ESTADOS_PROYECTO: Record<EstadoProyecto, { etiqueta: string; tono: Tono }> = {
  PROGRAMADO: { etiqueta: 'Programado', tono: 'acento' },
  EN_CURSO: { etiqueta: 'En curso', tono: 'alerta' },
  REALIZADO: { etiqueta: 'Realizado', tono: 'exito' },
  CANCELADO: { etiqueta: 'Cancelado', tono: 'neutro' },
}

export const NOMBRES_MES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
]

/** "Septiembre 2026". */
export const textoMes = (anio: number, mes: number) => `${NOMBRES_MES[mes - 1]} ${anio}`

export interface LineaDesglose {
  categoria: number | null
  categoria_nombre?: string
  /** Texto decimal de la API ("700000.00"). */
  valor: string
}

/** Un día agendado del calendario, con lo necesario del proyecto para pintarlo. */
export interface DiaAgendado {
  id: number
  proyecto: number
  proyecto_cliente: string
  proyecto_referencia: string
  proyecto_descripcion: string
  /** Estado del proyecto, para el color del trabajo en el calendario (T-62). */
  proyecto_estado: EstadoProyecto
  proyecto_estado_nombre: string
  empresa_codigo: CodigoEmpresa
  fecha: string
  /** 'HH:MM:SS' o null. */
  hora_inicio: string | null
  hora_fin: string | null
  descripcion: string
  /** Dónde es (estudio, dirección, ciudad). Opcional. */
  lugar: string
  notas: string
  activo: boolean
}

export interface ProyectoFila {
  id: number
  empresa_codigo: CodigoEmpresa
  cliente: number
  cliente_nombre: string
  referencia: string
  descripcion: string
  estado: EstadoProyecto
  estado_nombre: string
  fecha_inicio: string | null
  fecha_fin: string | null
  anio: number
  mes: number
  valor_neto: string
  cotizacion: number | null
  cotizacion_numero: string
}

export interface Proyecto extends ProyectoFila {
  empresa: CodigoEmpresa
  empresa_nombre: string
  desglose: LineaDesglose[]
  /** Solo los días vigentes (los quitados del calendario no vienen). */
  programacion: DiaAgendado[]
  notas: string
  creado_en: string
  actualizado_en: string
}

/** Lo que se envía al crear o editar. Sin `estado` (se cambia con sus acciones, D-20) ni `cotizacion`. */
export interface DatosProyecto {
  empresa: CodigoEmpresa
  cliente: number | null
  referencia: string
  descripcion: string
  fecha_inicio: string
  fecha_fin: string
  anio: string
  mes: string
  notas: string
  desglose: LineaDesglose[]
}

export interface ResumenProyectos {
  por_estado: Record<EstadoProyecto, { cantidad: number; valor: string }>
  total_cantidad: number
  /** Suma del valor neto sin los cancelados. */
  valor_neto: string
}
