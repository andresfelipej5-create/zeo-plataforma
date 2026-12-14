import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/client'
import { conParametros } from '../../api/tipos'
import { useInvalidarDinero } from '../../api/dinero'
import { usePermiso } from '../auth/AuthContext'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import type { Rango } from './filtros'
import {
  VER_TRIBUTARIO,
  type Agrupacion,
  type Alerta,
  type DatosHistorico,
  type DatosIva,
  type DatosPerfil,
  type DatosReservas,
  type DatosRetenciones,
  type DetalleObligacion,
  type EmpresaTributaria,
  type EstadoCompra,
  type EstadoVerificacion,
  type MovimientoReserva,
  type Obligacion,
  type Aplicable,
  type ReglaExplicada,
  type Reserva,
  type Simulacion,
  type Tablero,
  type TipoMovimiento,
  type TipoReserva,
} from './types'

const T = 'tributario'
const ruta = (r: string) => `/tributario/${r}`

/** Todo el control tributario cuelga de la clave `tributario`: cualquier cambio de dinero lo refresca. */
function useRefrescar() {
  const invalidarDinero = useInvalidarDinero()
  const qc = useQueryClient()
  return () => {
    invalidarDinero()
    void qc.invalidateQueries({ queryKey: [T] })
  }
}

function enviar<R>(r: string, empresa: CodigoEmpresa, datos?: unknown, metodo = 'POST') {
  return api<R>(conParametros(ruta(r), { empresa }), {
    method: metodo,
    body: datos === undefined ? undefined : JSON.stringify(datos),
  })
}

export function usePuedeVerTributario() {
  return usePermiso(VER_TRIBUTARIO)
}

export function usePermisosTributario() {
  return {
    declarar: usePermiso('tributario.change_obligaciontributaria'),
    pagar: usePermiso('tributario.add_pagoobligacion'),
    anularPago: usePermiso('tributario.change_pagoobligacion'),
    crearObligacion: usePermiso('tributario.add_obligaciontributaria'),
    reservar: usePermiso('tributario.add_movimientoreserva'),
    crearReserva: usePermiso('tributario.add_reservatributaria'),
    anularMovimiento: usePermiso('tributario.change_movimientoreserva'),
    revisarCompra: usePermiso('tributario.add_revisionivacompra'),
    verificarRetencion: usePermiso('tributario.add_verificacionretencion'),
    reparto: usePermiso('tributario.add_asignacionivarecaudo'),
    perfil: usePermiso('tributario.change_perfiltributario'),
    tarifaIca: usePermiso('tributario.add_reglatributaria'),
    nit: usePermiso('core.change_empresa'),
  }
}

// --- Lectura ----------------------------------------------------------------------------------------------------------

export function useEmpresasTributarias(activo = true) {
  return useQuery({
    queryKey: [T, 'empresas'],
    queryFn: () => api<EmpresaTributaria[]>(ruta('empresas/')),
    enabled: activo,
  })
}

function useLectura<R>(r: string, empresa: CodigoEmpresa | null, params: Record<string, unknown> = {}) {
  const p = { empresa, ...params }
  return useQuery({
    queryKey: [T, r, p],
    queryFn: () => api<R>(conParametros(ruta(r), p as Record<string, string>)),
    enabled: empresa !== null,
    placeholderData: keepPreviousData,
  })
}

export const useTablero = (e: CodigoEmpresa | null, r: Rango) => useLectura<Tablero>('tablero/', e, { ...r })
export const useIva = (e: CodigoEmpresa | null, r: Rango) => useLectura<DatosIva>('iva/', e, { ...r })
export const useRetenciones = (e: CodigoEmpresa | null, r: Rango) =>
  useLectura<DatosRetenciones>('retenciones/', e, { ...r })
export const useOtrosImpuestos = (e: CodigoEmpresa | null) =>
  useLectura<{ aplicables: Aplicable[]; obligaciones: Obligacion[] }>('otros/', e)
export const useCalendario = (e: CodigoEmpresa | null, r: Rango) =>
  useLectura<{ hoy: string; obligaciones: Obligacion[] }>('calendario/', e, { ...r })
export const useHistorico = (e: CodigoEmpresa | null, r: Rango, agrupacion: Agrupacion) =>
  useLectura<DatosHistorico>('historico/', e, { ...r, agrupacion })
export const useReglas = (e: CodigoEmpresa | null) =>
  useLectura<{ fecha: string; reglas: ReglaExplicada[] }>('reglas/', e)
export const useAlertas = (e: CodigoEmpresa | null) => useLectura<Alerta[]>('alertas/', e)
export const usePerfil = (e: CodigoEmpresa | null) => useLectura<DatosPerfil>('perfil/', e)
export const useReservas = (e: CodigoEmpresa | null) => useLectura<DatosReservas>('reservas/', e)
export const useEgresosImpuestos = (e: CodigoEmpresa | null, activo: boolean) =>
  useQuery({
    queryKey: [T, 'egresos-impuestos', e],
    queryFn: () =>
      api<{ id: number; fecha: string; concepto: string; valor: string; beneficiario: string }[]>(
        conParametros(ruta('egresos-impuestos/'), { empresa: e ?? '' }),
      ),
    enabled: e !== null && activo,
  })

export function useObligacion(id: number | null, empresa: CodigoEmpresa | null) {
  return useQuery({
    queryKey: [T, 'obligacion', id, empresa],
    queryFn: () => api<DetalleObligacion>(conParametros(ruta(`obligaciones/${id}/`), { empresa: empresa ?? '' })),
    enabled: id !== null && empresa !== null,
  })
}

export function useMovimientos(reserva: number | null, empresa: CodigoEmpresa | null) {
  return useQuery({
    queryKey: [T, 'movimientos', reserva, empresa],
    queryFn: () =>
      api<{ reserva: Reserva; movimientos: MovimientoReserva[] }>(
        conParametros(ruta(`reservas/${reserva}/movimientos/`), { empresa: empresa ?? '' }),
      ),
    enabled: reserva !== null && empresa !== null,
  })
}

/** Enlace de descarga del Excel: lo arma el servidor con cada fila y su documento de origen. */
export function enlaceExcel(empresa: CodigoEmpresa, r: Rango): string {
  return `/api/v1${conParametros(ruta('exportar/'), { empresa, desde: r.desde, hasta: r.hasta })}`
}

// --- Escritura --------------------------------------------------------------------------------------------------------

export interface DatosSimulacion {
  meses_base: 3 | 6 | 12
  horizonte: 3 | 6 | 12
  escenario: 'conservador' | 'moderado' | 'crecimiento' | 'personalizado'
  crecimiento?: string
  ventas_mensuales?: string | null
}

export function useSimular(empresa: CodigoEmpresa) {
  return useMutation({ mutationFn: (d: DatosSimulacion) => enviar<Simulacion>('simulacion/', empresa, d) })
}

export function useRevisarAlerta(empresa: CodigoEmpresa) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (clave: string) => enviar('alertas/revisar/', empresa, { clave }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [T] }),
  })
}

export function useGuardarPerfil(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (d: Record<string, unknown>) => enviar<DatosPerfil>('perfil/', empresa, d, 'PUT'),
    onSuccess: refrescar,
  })
}

export function useTarifaIca(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (d: { tarifa_por_mil: string; vigente_desde: string; fuente: string }) =>
      enviar('perfil/tarifa-ica/', empresa, d),
    onSuccess: refrescar,
  })
}

export function useGenerarObligaciones(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (anio: number) =>
      enviar<{ creadas: number; existentes: number; sin_fecha: number }>('obligaciones/generar/', empresa, { anio }),
    onSuccess: refrescar,
  })
}

export interface DatosPago {
  valor: string
  fecha: string
  referencia?: string
  reserva?: number | null
  egreso?: number | null
}

export function useDeclarar(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...d }: { id: number; valor_declarado: string; fecha_presentacion: string; numero_formulario: string; pago?: DatosPago | null }) =>
      enviar<DetalleObligacion>(`obligaciones/${id}/declarar/`, empresa, d),
    onSuccess: refrescar,
  })
}

export function usePagar(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...d }: DatosPago & { id: number }) =>
      enviar<DetalleObligacion>(`obligaciones/${id}/pagos/`, empresa, d),
    onSuccess: refrescar,
  })
}

export function useAnularPago(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (id: number) => enviar<DetalleObligacion>(`pagos/${id}/anular/`, empresa),
    onSuccess: refrescar,
  })
}

export function useCambiarObligacion(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...d }: { id: number; ajuste?: string; nota_ajuste?: string; notas?: string; fecha_vencimiento?: string | null }) =>
      enviar<DetalleObligacion>(`obligaciones/${id}/`, empresa, d, 'PATCH'),
    onSuccess: refrescar,
  })
}

export function usePorVerificar(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (id: number) => enviar<DetalleObligacion>(`obligaciones/${id}/por-verificar/`, empresa),
    onSuccess: refrescar,
  })
}

export function useCrearReserva(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: (d: { tipo: TipoReserva; nombre?: string }) => enviar<{ id: number }>('reservas/', empresa, d),
    onSuccess: refrescar,
  })
}

export function useMovimientoReserva(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({
      reserva,
      ...d
    }: {
      reserva: number
      tipo: Exclude<TipoMovimiento, 'PAGO_IMPUESTO'>
      fecha: string
      valor: string
      descripcion?: string
      referencia?: string
    }) => enviar<{ id: number }>(`reservas/${reserva}/movimientos/`, empresa, d),
    onSuccess: refrescar,
  })
}

export function useAnularMovimiento(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, motivo }: { id: number; motivo: string }) =>
      enviar(`movimientos/${id}/anular/`, empresa, { motivo }),
    onSuccess: refrescar,
  })
}

export function useRevisarCompra(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...d }: { id: number; estado: EstadoCompra; motivo?: string; periodo_descuento?: string | null }) =>
      enviar(`compras/${id}/revisar/`, empresa, d),
    onSuccess: refrescar,
  })
}

export function useVerificarRetencion(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, ...d }: { id: number; estado: EstadoVerificacion; retencion_iva?: string; soporte?: string }) =>
      enviar(`retenciones-recibidas/${id}/verificar/`, empresa, d),
    onSuccess: refrescar,
  })
}

export function useRepartoIva(empresa: CodigoEmpresa) {
  const refrescar = useRefrescar()
  return useMutation({
    mutationFn: ({ id, modo }: { id: number; modo: 'PROPORCIONAL' | 'IVA_PRIMERO' | 'IVA_AL_FINAL' }) =>
      enviar(`pagos-recibidos/${id}/reparto-iva/`, empresa, { modo }),
    onSuccess: refrescar,
  })
}
