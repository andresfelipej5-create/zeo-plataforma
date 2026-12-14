import { useNavigate, useSearchParams } from 'react-router'
import { BarraFiltros } from '../../components/BarraFiltros'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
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
import { useProyectos, useResumenProyectos, type FiltrosProyectos } from './api'
import { ESTADOS_PROYECTO, NOMBRES_MES, textoMes, type EstadoProyecto, type ProyectoFila } from './types'

const COLUMNAS: Columna<ProyectoFila>[] = [
  {
    clave: 'mes',
    titulo: 'Cuándo',
    render: (p) => (
      <span className="whitespace-nowrap">
        {p.fecha_inicio ? formatoFecha(p.fecha_inicio) : textoMes(p.anio, p.mes)}
      </span>
    ),
    valorOrden: (p) => p.fecha_inicio ?? `${p.anio}-${String(p.mes).padStart(2, '0')}`,
  },
  { clave: 'cliente', titulo: 'Cliente', render: (p) => p.cliente_nombre, valorOrden: (p) => p.cliente_nombre },
  {
    clave: 'trabajo',
    titulo: 'Trabajo',
    render: (p) => [p.referencia, p.descripcion].filter(Boolean).join(' · ') || '—',
  },
  { clave: 'empresa', titulo: 'Empresa', render: (p) => (p.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB') },
  {
    clave: 'cotizacion',
    titulo: 'Cotización',
    render: (p) =>
      p.cotizacion_numero ? <span className="whitespace-nowrap">{p.cotizacion_numero}</span> : 'Sin cotización',
  },
  {
    clave: 'estado',
    titulo: 'Estado',
    render: (p) => <Insignia tono={ESTADOS_PROYECTO[p.estado].tono}>{ESTADOS_PROYECTO[p.estado].etiqueta}</Insignia>,
    valorOrden: (p) => p.estado,
  },
  {
    clave: 'valor',
    titulo: 'Valor antes de IVA',
    alinear: 'derecha',
    render: (p) => formatoPesos(p.valor_neto),
    valorOrden: (p) => Number(p.valor_neto),
  },
]

const PESTANAS: { valor: '' | EstadoProyecto; etiqueta: string }[] = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'PROGRAMADO', etiqueta: 'Programados' },
  { valor: 'EN_CURSO', etiqueta: 'En curso' },
  { valor: 'REALIZADO', etiqueta: 'Realizados' },
  { valor: 'CANCELADO', etiqueta: 'Cancelados' },
]

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 8 }, (_, i) => String(ANIO_ACTUAL + 1 - i)).map((a) => ({ valor: a, etiqueta: a }))
const MESES = NOMBRES_MES.map((nombre, i) => ({ valor: String(i + 1), etiqueta: nombre }))

/** Lista de proyectos con búsqueda en lenguaje sencillo ("rio septiembre") y filtros en la dirección. */
export function ProyectosPage() {
  const navegar = useNavigate()
  const puedeCrear = usePermiso('proyectos.add_proyecto')
  const { empresa } = useEmpresa()
  const [parametros, setParametros] = useSearchParams()
  const busqueda = parametros.get('q') ?? ''
  const estado = (parametros.get('estado') ?? '') as '' | EstadoProyecto
  const cliente = Number(parametros.get('cliente')) || null
  const anio = parametros.get('anio') ?? ''
  const mes = parametros.get('mes') ?? ''
  const sinAgendar = parametros.get('agendado') === 'false'
  const pagina = Number(parametros.get('pagina')) || 1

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

  const q = useDebounce(busqueda.trim())
  const filtrosComunes: Omit<FiltrosProyectos, 'estado' | 'page'> = {
    ...parametroEmpresa(empresa),
    q,
    cliente: cliente ?? '',
    anio: anio ? Number(anio) : '',
    mes: mes ? Number(mes) : '',
    agendado: sinAgendar ? 'false' : '',
  }
  const {
    data,
    isPending,
    isError,
    error: errorCarga,
    refetch,
  } = useProyectos({ ...filtrosComunes, estado, page: pagina })
  const { data: resumen } = useResumenProyectos(filtrosComunes)
  const hayFiltros = Boolean(busqueda || estado || cliente || anio || mes || sinAgendar)

  return (
    <>
      <EncabezadoPagina
        titulo="Proyectos"
        descripcion="Los trabajos aprobados. Se crean solos al aprobar una cotización. Toca uno para ver sus datos y agendar sus días."
        acciones={
          puedeCrear && (
            <Boton variante="secundario" icono="mas" onClick={() => navegar('/proyectos/nuevo')}>
              Proyecto sin cotización
            </Boton>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
        <Tarjeta
          titulo="Proyectos"
          valor={resumen?.total_cantidad ?? '—'}
          detalle={`${resumen?.por_estado.PROGRAMADO?.cantidad ?? 0} programados · ${resumen?.por_estado.EN_CURSO?.cantidad ?? 0} en curso`}
        />
        <Tarjeta
          titulo="Valor de los trabajos"
          valor={formatoPesos(resumen?.valor_neto)}
          detalle="Antes de IVA · sin los cancelados"
          tono="acento"
        />
        <Tarjeta
          titulo="Realizados"
          valor={resumen?.por_estado.REALIZADO.cantidad ?? '—'}
          detalle={formatoPesos(resumen?.por_estado.REALIZADO.valor)}
          tono="exito"
        />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Pestanas
          variante="filtro"
          etiqueta="Filtrar por estado"
          opciones={PESTANAS.map((p) => ({
            ...p,
            conteo: (p.valor ? resumen?.por_estado[p.valor]?.cantidad : resumen?.total_cantidad) ?? 0,
          }))}
          valor={estado}
          onCambio={(v) => filtrar({ estado: v || null })}
        />
        <span className="hidden h-6 w-px bg-borde sm:block" aria-hidden="true" />
        <Pestanas
          variante="filtro"
          etiqueta="Agenda"
          opciones={[{ valor: 'si', etiqueta: 'Sin día en el calendario', icono: 'calendario', tono: 'alerta' }]}
          valor={sinAgendar ? 'si' : ''}
          onCambio={() => filtrar({ agendado: sinAgendar ? null : 'false' })}
        />
      </div>

      <BarraFiltros
        className="grid items-start gap-4 md:grid-cols-[2fr_2fr_1fr_1fr]"
        activos={[busqueda, cliente, anio, mes].filter(Boolean).length}
      >
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Ej.: rio septiembre"
          ayuda="Escribe como hablarías: cliente, marca, mes o año."
          value={busqueda}
          onChange={(e) => filtrar({ q: e.target.value })}
        />
        <FiltroCliente valor={cliente} onCambio={(id) => filtrar({ cliente: id ? String(id) : null })} />
        <CampoSelect
          etiqueta="Mes"
          opcionVacia="Todos"
          opciones={MESES}
          value={mes}
          onChange={(e) => filtrar({ mes: e.target.value || null })}
        />
        <CampoSelect
          etiqueta="Año"
          opcionVacia="Todos"
          opciones={ANIOS}
          value={anio}
          onChange={(e) => filtrar({ anio: e.target.value || null })}
        />
        {hayFiltros && (
          <div className="flex items-center justify-between gap-3 md:col-span-4">
            <p className="text-sm text-tinta-suave" aria-live="polite">
              {data ? `${data.count} ${data.count === 1 ? 'proyecto encontrado' : 'proyectos encontrados'}` : ''}
            </p>
            <Boton variante="enlace" onClick={() => setParametros({}, { replace: true })}>
              Quitar filtros
            </Boton>
          </div>
        )}
      </BarraFiltros>

      {isError ? (
        <ErrorCarga error={errorCarga} que="los proyectos" onReintentar={refetch} />
      ) : (
        <>
          <Tabla
            titulo="Proyectos"
            columnas={COLUMNAS}
            filas={data?.results ?? []}
            claveFila={(p) => p.id}
            cargando={isPending}
            onFilaClick={(p) => navegar(`/proyectos/${p.id}`)}
            vacio={
              hayFiltros
                ? 'No hay proyectos con esos filtros. Pruebe «Quitar filtros».'
                : 'Todavía no hay proyectos. Se crean al aprobar una cotización.'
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
