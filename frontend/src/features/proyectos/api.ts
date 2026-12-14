import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { useInvalidarDinero } from '../../api/dinero'
import { conParametros, type Paginado } from '../../api/tipos'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type { DatosProyecto, DiaAgendado, Proyecto, ProyectoFila, ResumenProyectos } from './types'

export interface FiltrosProyectos {
  empresa?: CodigoEmpresa
  /** Búsqueda como se habla: "rio septiembre", "fusion 2026". */
  q?: string
  estado?: string
  cliente?: number | ''
  anio?: number | ''
  mes?: number | ''
  /** 'false' = proyectos sin ningún día en el calendario. */
  agendado?: 'true' | 'false' | ''
  page?: number
}

const CLAVE = 'proyectos'
const CALENDARIO = 'programacion'

export function useProyectos(filtros: FiltrosProyectos) {
  return useQuery({
    queryKey: [CLAVE, 'lista', filtros],
    queryFn: () => api<Paginado<ProyectoFila>>(conParametros('/proyectos/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function useResumenProyectos(filtros: Omit<FiltrosProyectos, 'estado' | 'page'>) {
  return useQuery({
    queryKey: [CLAVE, 'resumen', filtros],
    queryFn: () => api<ResumenProyectos>(conParametros('/proyectos/resumen/', { ...filtros })),
    placeholderData: keepPreviousData,
  })
}

export function useProyecto(id: number | null) {
  return useQuery({
    queryKey: [CLAVE, 'detalle', id],
    queryFn: () => api<Proyecto>(`/proyectos/${id}/`),
    enabled: id !== null,
  })
}

/** Cuerpo para la API. `conValor` = false en proyectos que vienen de una cotización (su valor no se cambia). */
export function cuerpoProyecto(datos: DatosProyecto, conValor: boolean) {
  const cuerpo: Record<string, unknown> = {
    empresa: datos.empresa,
    cliente: datos.cliente,
    referencia: datos.referencia,
    descripcion: datos.descripcion,
    fecha_inicio: datos.fecha_inicio || null,
    fecha_fin: datos.fecha_fin || null,
    notas: datos.notas,
  }
  // Sin fecha de inicio, el mes del trabajo se elige a mano; con fecha, el servidor lo saca de ella.
  if (!datos.fecha_inicio) {
    cuerpo.anio = datos.anio ? Number(datos.anio) : null
    cuerpo.mes = datos.mes ? Number(datos.mes) : null
  }
  if (conValor) {
    cuerpo.desglose = datos.desglose
      .filter((d) => d.categoria !== null)
      .map((d) => ({ categoria: d.categoria, valor: d.valor || '0' }))
  }
  return cuerpo
}

function useInvalidarTodo() {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: [CLAVE] })
    void queryClient.invalidateQueries({ queryKey: [CALENDARIO] })
  }
}

export function useGuardarProyecto() {
  const invalidar = useInvalidarTodo()
  return useMutation({
    mutationFn: ({ id, cuerpo }: { id?: number; cuerpo: Record<string, unknown> }) =>
      api<Proyecto>(id ? `/proyectos/${id}/` : '/proyectos/', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(cuerpo),
      }),
    onSuccess: invalidar,
  })
}

export type AccionEstado = 'iniciar' | 'realizar' | 'cancelar' | 'reabrir'

/** Cambia el estado del trabajo (D-20). El servidor valida qué cambios se permiten. */
export function useCambiarEstadoProyecto() {
  const invalidar = useInvalidarTodo()
  const invalidarDinero = useInvalidarDinero()
  return useMutation({
    mutationFn: ({ id, accion }: { id: number; accion: AccionEstado }) =>
      api<Proyecto>(`/proyectos/${id}/${accion}/`, { method: 'POST' }),
    onSuccess: () => {
      invalidar()
      invalidarDinero()
    },
  })
}

export interface DatosAgendar {
  desde: string
  hasta: string
  descripcion: string
  /** 'HH:MM' o null. */
  hora_inicio?: string | null
  hora_fin?: string | null
}

/** Recordatorio del día: lo agendado de hoy a 7 días (fecha de Bogotá, la da el servidor). */
export interface Agenda {
  hoy: string
  dias: DiaAgendado[]
  /** Proyectos programados que no tienen ningún día en el calendario. */
  sin_agendar: number
}

export function useAgenda(empresa?: CodigoEmpresa, activo = true) {
  return useQuery({
    queryKey: [CALENDARIO, 'agenda', empresa ?? ''],
    queryFn: () => api<Agenda>(conParametros('/programacion/agenda/', { empresa })),
    enabled: activo,
    // Se refresca sola cada 10 minutos (y al volver a la pestaña) para que el recordatorio esté al día.
    refetchInterval: 10 * 60 * 1000,
  })
}

/** Agenda un día por fecha entre `desde` y `hasta` (los ya agendados se saltan). */
export function useAgendar() {
  const invalidar = useInvalidarTodo()
  return useMutation({
    mutationFn: ({ proyecto, datos }: { proyecto: number; datos: DatosAgendar }) =>
      api<{ agendados: number }>(`/proyectos/${proyecto}/agendar/`, {
        method: 'POST',
        body: JSON.stringify(datos),
      }),
    onSuccess: invalidar,
  })
}

export type CambiosDia = Partial<Pick<DiaAgendado, 'activo' | 'descripcion' | 'fecha' | 'hora_inicio' | 'hora_fin' | 'lugar'>>

/** Quita (activo=false), mueve o cambia un día agendado. Nunca se borra. */
export function useCambiarDia() {
  const invalidar = useInvalidarTodo()
  return useMutation({
    mutationFn: ({ id, datos }: { id: number; datos: CambiosDia }) =>
      api<DiaAgendado>(`/programacion/${id}/`, { method: 'PATCH', body: JSON.stringify(datos) }),
    onSuccess: invalidar,
  })
}

/** Días agendados (vigentes) entre dos fechas, para el calendario. */
export function useCalendario(filtros: { desde: string; hasta: string; empresa?: CodigoEmpresa }) {
  return useQuery({
    queryKey: [CALENDARIO, filtros],
    queryFn: () => api<DiaAgendado[]>(conParametros('/programacion/', { ...filtros, activo: true })),
    placeholderData: keepPreviousData,
  })
}
