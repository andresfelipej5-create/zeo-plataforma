import { useNavigate, useSearchParams } from 'react-router'
import { BarraFiltros } from '../../components/BarraFiltros'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Insignia } from '../../components/Insignia'
import { Paginador } from '../../components/Paginador'
import { Pestanas } from '../../components/Pestanas'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { FiltroCliente } from '../clientes/FiltroCliente'
import { parametroEmpresa, useEmpresa } from '../empresa/EmpresaContext'
import { useCotizaciones, useResumenCotizaciones, type FiltrosCotizaciones } from './api'
import { esPeriodo, PERIODOS, rangoPeriodo, type Periodo } from './periodos'
import { ESTADOS, type CotizacionFila, type EstadoCotizacion } from './types'

const COLUMNAS: Columna<CotizacionFila>[] = [
  {
    clave: 'numero',
    titulo: 'N.º',
    render: (c) => <span className="font-medium whitespace-nowrap">{c.numero}</span>,
    valorOrden: (c) => c.numero,
  },
  {
    clave: 'fecha',
    titulo: 'Fecha',
    render: (c) => <span className="whitespace-nowrap">{formatoFecha(c.fecha)}</span>,
    valorOrden: (c) => c.fecha,
  },
  { clave: 'cliente', titulo: 'Cliente', render: (c) => c.cliente_nombre, valorOrden: (c) => c.cliente_nombre },
  {
    clave: 'trabajo',
    titulo: 'Trabajo',
    render: (c) => [c.referencia, c.trabajo].filter(Boolean).join(' · ') || '—',
  },
  { clave: 'empresa', titulo: 'Empresa', render: (c) => (c.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB') },
  {
    clave: 'estado',
    titulo: 'Estado',
    render: (c) => <Insignia tono={ESTADOS[c.estado].tono}>{ESTADOS[c.estado].etiqueta}</Insignia>,
    valorOrden: (c) => c.estado,
  },
  {
    clave: 'total',
    titulo: 'Total (COP)',
    alinear: 'derecha',
    render: (c) => formatoPesos(c.total),
    valorOrden: (c) => Number(c.total),
  },
]

/** Pestañas de estado, en el orden del proceso. */
const PESTANAS: { valor: '' | EstadoCotizacion; etiqueta: string }[] = [
  { valor: '', etiqueta: 'Todas' },
  { valor: 'BORRADOR', etiqueta: 'En preparación' },
  { valor: 'ENVIADA', etiqueta: 'Esperando respuesta' },
  { valor: 'APROBADA', etiqueta: 'Aprobadas' },
  { valor: 'RECHAZADA', etiqueta: 'Rechazadas' },
  { valor: 'ANULADA', etiqueta: 'Anuladas' },
  { valor: 'REEMPLAZADA', etiqueta: 'Versiones anteriores' },
]

/** Historial de cotizaciones con resumen, pestañas por estado y filtros que se aplican solos. */
export function CotizacionesPage() {
  const navegar = useNavigate()
  const puedeCrear = usePermiso('cotizaciones.add_cotizacion')
  const { empresa } = useEmpresa()
  // Los filtros viven en la dirección (URL): al volver de una cotización siguen puestos.
  const [parametros, setParametros] = useSearchParams()
  const busqueda = parametros.get('q') ?? ''
  const estado = (parametros.get('estado') ?? '') as '' | EstadoCotizacion
  const cliente = Number(parametros.get('cliente')) || null
  const periodo: Periodo = esPeriodo(parametros.get('periodo')) ? (parametros.get('periodo') as Periodo) : 'todo'
  const pagina = Number(parametros.get('pagina')) || 1
  const rango =
    periodo === 'rango'
      ? { desde: parametros.get('desde') ?? '', hasta: parametros.get('hasta') ?? '' }
      : rangoPeriodo(periodo)

  /** Cambia filtros y vuelve a la página 1. Los vacíos se quitan de la dirección. */
  function filtrar(cambios: Record<string, string | null>) {
    setParametros(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales)
        for (const [clave, valor] of Object.entries(cambios)) {
          if (valor) nuevos.set(clave, valor)
          else nuevos.delete(clave)
        }
        if (!('pagina' in cambios)) nuevos.delete('pagina')
        return nuevos
      },
      { replace: true },
    )
  }

  const search = useDebounce(busqueda.trim())
  const filtrosComunes: Omit<FiltrosCotizaciones, 'estado' | 'page'> = {
    ...parametroEmpresa(empresa),
    search,
    cliente: cliente ?? '',
    desde: rango.desde,
    hasta: rango.hasta,
  }
  const {
    data,
    isPending,
    isError,
    error: errorCarga,
    refetch,
  } = useCotizaciones({ ...filtrosComunes, estado, page: pagina })
  const { data: resumen } = useResumenCotizaciones(filtrosComunes)
  const hayFiltros = Boolean(busqueda || estado || cliente || periodo !== 'todo')

  return (
    <>
      <EncabezadoPagina
        titulo="Cotizaciones"
        descripcion="Historial de todas las cotizaciones. Toque una para verla, imprimirla o marcar la respuesta del cliente."
        acciones={
          puedeCrear && (
            <Boton
              icono="mas"
              onClick={() => navegar(cliente ? `/cotizaciones/nueva?cliente=${cliente}` : '/cotizaciones/nueva')}
            >
              Nueva cotización
            </Boton>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Tarjeta
          titulo="Cotizaciones"
          valor={resumen?.total_cantidad ?? '—'}
          detalle={`${resumen?.por_estado.ENVIADA.cantidad ?? 0} esperando respuesta`}
        />
        <Tarjeta
          titulo="Valor cotizado"
          valor={formatoPesos(resumen?.valor_cotizado)}
          detalle="Sin las anuladas · con IVA"
          tono="acento"
        />
        <Tarjeta
          titulo="Valor aprobado"
          valor={formatoPesos(resumen?.valor_aprobado)}
          detalle={`${resumen?.por_estado.APROBADA.cantidad ?? 0} aprobadas`}
          tono="exito"
        />
        <Tarjeta
          titulo="Tasa de aprobación"
          valor={resumen?.tasa_aprobacion == null ? '—' : `${resumen.tasa_aprobacion} %`}
          detalle="De las que el cliente ya respondió"
          tono={resumen?.tasa_aprobacion != null && resumen.tasa_aprobacion < 50 ? 'alerta' : 'neutro'}
        />
      </div>

      <Pestanas
        variante="filtro"
        etiqueta="Filtrar por estado"
        className="mb-4"
        opciones={PESTANAS.map((p) => ({
          ...p,
          conteo: (p.valor ? resumen?.por_estado[p.valor].cantidad : resumen?.total_cantidad) ?? 0,
        }))}
        valor={estado}
        onCambio={(v) => filtrar({ estado: v || null })}
      />

      <BarraFiltros
        className="grid items-start gap-4 md:grid-cols-[1fr_1fr_14rem]"
        activos={[busqueda, cliente, periodo !== 'todo'].filter(Boolean).length}
      >
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Número, marca o trabajo"
          value={busqueda}
          onChange={(e) => filtrar({ q: e.target.value })}
        />
        <FiltroCliente valor={cliente} onCambio={(id) => filtrar({ cliente: id ? String(id) : null })} />
        <CampoSelect
          etiqueta="Fechas"
          opciones={PERIODOS}
          value={periodo}
          onChange={(e) => filtrar({ periodo: e.target.value === 'todo' ? null : e.target.value })}
        />
        {periodo === 'rango' && (
          <div className="grid gap-4 sm:grid-cols-2 md:col-span-3 md:max-w-xl">
            <CampoFecha etiqueta="Desde" valor={rango.desde ?? ''} onCambio={(v) => filtrar({ desde: v })} />
            <CampoFecha etiqueta="Hasta" valor={rango.hasta ?? ''} onCambio={(v) => filtrar({ hasta: v })} />
          </div>
        )}
        {hayFiltros && (
          <div className="flex items-center justify-between gap-3 md:col-span-3">
            <p className="text-sm text-tinta-suave" aria-live="polite">
              {data ? `${data.count} ${data.count === 1 ? 'cotización encontrada' : 'cotizaciones encontradas'}` : ''}
              {rango.desde && rango.hasta ? ` · del ${formatoFecha(rango.desde)} al ${formatoFecha(rango.hasta)}` : ''}
            </p>
            <Boton variante="enlace" onClick={() => setParametros({}, { replace: true })}>
              Quitar filtros
            </Boton>
          </div>
        )}
      </BarraFiltros>

      {isError ? (
        <ErrorCarga error={errorCarga} que="las cotizaciones" onReintentar={refetch} />
      ) : (
        <>
          <Tabla
            titulo="Cotizaciones"
            columnas={COLUMNAS}
            filas={data?.results ?? []}
            claveFila={(c) => c.id}
            cargando={isPending}
            onFilaClick={(c) => navegar(`/cotizaciones/${c.id}`)}
            vacio={
              hayFiltros
                ? 'No hay cotizaciones con esos filtros. Pruebe «Quitar filtros».'
                : 'Todavía no hay cotizaciones. Empiece con «Nueva cotización».'
            }
          />
          <Paginador
            pagina={pagina}
            total={data?.count ?? 0}
            onCambio={(p) => filtrar({ pagina: p > 1 ? String(p) : null })}
          />
        </>
      )}
    </>
  )
}
