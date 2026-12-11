import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros } from '../../api/tipos'
import { usePermiso } from '../auth/AuthContext'
import { parametroEmpresa, type FiltroEmpresa } from '../empresa/EmpresaContext'
import { VER_RENTABILIDAD, type FiltrosRentabilidad, type Rentabilidad, type RentabilidadProyecto } from './types'

const RENTABILIDAD = 'rentabilidad'

/** La rentabilidad pide ver los proyectos y sus costos. */
export function usePuedeVerRentabilidad() {
  const proyectos = usePermiso(VER_RENTABILIDAD[0])
  const costos = usePermiso(VER_RENTABILIDAD[1])
  return proyectos && costos
}

export function useRentabilidad(empresa: FiltroEmpresa, f: FiltrosRentabilidad) {
  const p = {
    ...parametroEmpresa(empresa),
    anio: f.anio,
    mes: f.mes,
    cliente: f.cliente,
    estado: f.estado,
    q: f.q,
    orden: f.orden,
  }
  return useQuery({
    queryKey: [RENTABILIDAD, p],
    queryFn: () => api<Rentabilidad>(conParametros('/rentabilidad/', p)),
    placeholderData: keepPreviousData,
  })
}

export function useRentabilidadProyecto(id: number, activo = true) {
  return useQuery({
    queryKey: [RENTABILIDAD, 'proyecto', id],
    queryFn: () => api<RentabilidadProyecto>(`/rentabilidad/proyectos/${id}/`),
    enabled: activo,
  })
}
