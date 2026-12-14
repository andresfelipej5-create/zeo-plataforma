import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { notificar } from '../../components/notificar'
import { Pestanas } from '../../components/Pestanas'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useCalendario, useGenerarObligaciones, usePermisosTributario } from './api'
import { ListaObligaciones, Seccion } from './comunes'
import type { Obligacion, EstadoObligacion } from './types'

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

type Filtro = 'todas' | 'pendientes' | 'pagadas'
const PENDIENTES: EstadoObligacion[] = ['VENCIDA', 'PROXIMA', 'PENDIENTE', 'DECLARADA', 'POR_VERIFICAR', 'SIN_FECHA']

/**
 * Calendario tributario del año: fechas oficiales según el último dígito del NIT (cargadas desde el calendario de la
 * DIAN), con su estado. El año se elige aparte del filtro de periodo: el calendario siempre se ve completo.
 */
export function VistaCalendario({
  empresa,
  hoy,
  abrirObligacion,
}: {
  empresa: CodigoEmpresa
  hoy: string
  abrirObligacion: (o: Obligacion) => void
}) {
  const anioHoy = Number(hoy.slice(0, 4))
  const [anio, setAnio] = useState(anioHoy)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const rango = { desde: `${anio}-01-01`, hasta: `${anio}-12-31` }
  const { data, isPending, isError, error, refetch, isFetching } = useCalendario(empresa, rango)
  const generar = useGenerarObligaciones(empresa)
  const permisos = usePermisosTributario()

  const crear = () =>
    generar.mutate(anio, {
      onSuccess: (r) =>
        notificar(
          r.creadas === 0
            ? 'Ya estaban todas las obligaciones del año.'
            : `Se crearon ${r.creadas} obligaciones.${r.sin_fecha > 0 ? ` ${r.sin_fecha} quedan sin fecha oficial.` : ''}`,
        ),
      onError: (e) => notificar(erroresDeApi(e).general ?? 'No se pudieron crear.', { tono: 'peligro' }),
    })

  const lista = (data?.obligaciones ?? []).filter((o) =>
    filtro === 'todas' ? true : filtro === 'pagadas' ? o.estado === 'PAGADA' : PENDIENTES.includes(o.estado),
  )
  const sinFecha = lista.filter((o) => !o.fecha_vencimiento)
  const porMes = new Map<number, Obligacion[]>()
  for (const o of lista.filter((x) => x.fecha_vencimiento).sort((a, b) => (a.fecha_vencimiento! < b.fecha_vencimiento! ? -1 : 1))) {
    const m = Number(o.fecha_vencimiento!.slice(5, 7))
    porMes.set(m, [...(porMes.get(m) ?? []), o])
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Boton variante="secundario" tamano="sm" icono="flecha-izquierda" aria-label="Año anterior" onClick={() => setAnio(anio - 1)} />
          <span className="min-w-16 text-center text-lg font-semibold">{anio}</span>
          <Boton variante="secundario" tamano="sm" icono="flecha-derecha" aria-label="Año siguiente" onClick={() => setAnio(anio + 1)} />
        </div>
        <Pestanas
          etiqueta="Qué obligaciones ver"
          variante="filtro"
          valor={filtro}
          onCambio={setFiltro}
          opciones={[
            { valor: 'todas', etiqueta: 'Todas' },
            { valor: 'pendientes', etiqueta: 'Pendientes' },
            { valor: 'pagadas', etiqueta: 'Pagadas' },
          ]}
        />
        {permisos.crearObligacion && (
          <Boton variante="secundario" icono="agendar" cargando={generar.isPending} onClick={crear}>
            Crear las obligaciones de {anio}
          </Boton>
        )}
      </div>

      {isError ? (
        <ErrorCarga error={error} que="el calendario" onReintentar={refetch} />
      ) : isPending ? (
        <CargandoBloque filas={6} />
      ) : data.obligaciones.length === 0 ? (
        <Aviso tono="neutro" titulo={`No hay obligaciones de ${anio}`}>
          {permisos.crearObligacion
            ? `Usa «Crear las obligaciones de ${anio}»: la plataforma las crea según tu perfil y el último dígito de tu NIT.`
            : 'Pídele a quien maneja los impuestos que las cree.'}
          {anio > anioHoy && ' Si la DIAN aún no publica el calendario de ese año, quedarán sin fecha hasta que se cargue.'}
        </Aviso>
      ) : (
        <div className={`grid gap-4 xl:grid-cols-2 ${isFetching ? 'opacity-80' : ''}`}>
          {[...porMes.entries()].map(([mes, obs]) => (
            <Seccion key={mes} titulo={`${MESES[mes - 1]} ${anio}`}>
              <ListaObligaciones obligaciones={obs} hoy={hoy} onElegir={abrirObligacion} />
            </Seccion>
          ))}
          {sinFecha.length > 0 && (
            <Seccion
              titulo="Sin fecha oficial"
              ayuda="No hay calendario oficial cargado para estos periodos (por ejemplo, el del año siguiente o el de ICA de tu municipio). Se completan solos cuando se cargue la fuente."
            >
              <ListaObligaciones obligaciones={sinFecha} hoy={hoy} onElegir={abrirObligacion} />
            </Seccion>
          )}
          {lista.length === 0 && <p className="text-tinta-suave">Nada con este filtro.</p>}
        </div>
      )}
    </div>
  )
}
