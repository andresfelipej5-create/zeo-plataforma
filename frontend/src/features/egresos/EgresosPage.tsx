import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ErrorCarga } from '../../components/ErrorCarga'
import { BarraFiltros } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { BarrasHorizontales } from '../../components/graficos/BarrasHorizontales'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { Paginador } from '../../components/Paginador'
import { Pestanas } from '../../components/Pestanas'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { hoyLocal, rangoMes } from '../costos/fechas'
import { useEmpresa, type FiltroEmpresa } from '../empresa/EmpresaContext'
import { useCategoriasEgreso, useEgresos, useResumenEgresos } from './api'
import { PanelEgreso } from './PanelEgreso'
import { RegistrarEgresos } from './RegistrarEgresos'
import { NOMBRE_EMPRESA, type Egreso } from './types'
import { VistaFacturasPorPagar } from './VistaFacturasPorPagar'
import { VistaGastosFijos } from './VistaGastosFijos'

const COLOR_SALIO = 'var(--color-serie-pagar)'

const COLUMNAS: Columna<Egreso>[] = [
  { clave: 'fecha', titulo: 'Fecha', render: (e) => formatoFecha(e.fecha), valorOrden: (e) => e.fecha },
  {
    clave: 'concepto',
    titulo: 'Qué se pagó',
    render: (e) => (
      <span>
        <span className="font-medium">{e.concepto}</span>
        {e.pagado_a && <span className="block text-sm text-tinta-suave">A {e.pagado_a}</span>}
      </span>
    ),
    valorOrden: (e) => e.concepto,
  },
  {
    clave: 'categoria',
    titulo: 'Categoría',
    render: (e) => (
      <span>
        {e.categoria_nombre}
        <span className="block text-sm text-tinta-suave">
          {NOMBRE_EMPRESA[e.empresa]}
          {e.gasto_fijo_concepto ? ` · gasto fijo: ${e.gasto_fijo_concepto}` : ''}
        </span>
      </span>
    ),
    valorOrden: (e) => e.categoria_nombre,
  },
  { clave: 'cuenta', titulo: 'Salió de', render: (e) => e.cuenta_nombre || 'Otro medio' },
  {
    clave: 'valor',
    titulo: 'Valor',
    alinear: 'derecha',
    render: (e) =>
      e.activo ? (
        <strong>{formatoPesos(e.valor)}</strong>
      ) : (
        <span>
          <s className="text-tinta-suave">{formatoPesos(e.valor)}</s>
          <span className="block">
            <Insignia tono="neutro">Anulado</Insignia>
          </span>
        </span>
      ),
    valorOrden: (e) => Number(e.valor),
  },
]

type Vista = 'egresos' | 'por-pagar' | 'gastos-fijos'

const VISTAS: { valor: Vista; etiqueta: string }[] = [
  { valor: 'egresos', etiqueta: 'Egresos' },
  { valor: 'por-pagar', etiqueta: 'Facturas por pagar' },
  { valor: 'gastos-fijos', etiqueta: 'Gastos fijos del mes' },
]

/**
 * Egresos (etapa 10): lo que sale de la empresa y no es el pago de un costo de un trabajo. Pestañas: la lista de
 * egresos (E10-1) y los gastos fijos del mes, planeado vs pagado (E10-2). La pestaña va en la URL (`?vista=`).
 */
export function EgresosPage() {
  const { empresa } = useEmpresa()
  const [params, setParams] = useSearchParams()
  const pedida = params.get('vista')
  const vista: Vista = pedida === 'gastos-fijos' || pedida === 'por-pagar' ? pedida : 'egresos'
  const puedeRegistrar = usePermiso('egresos.add_egreso')
  const [registrando, setRegistrando] = useState(false)
  const avisar = (mensaje: string) => notificar(mensaje)

  return (
    <>
      <EncabezadoPagina
        titulo="Egresos"
        descripcion="Lo que sale de la empresa y no es el pago de un costo de un trabajo: impuestos, nómina, arriendo, servicios… Los pagos a proveedores por un trabajo se registran en Cartera › Por pagar."
        acciones={
          puedeRegistrar ? (
            <Boton icono="mas" onClick={() => setRegistrando(true)}>
              Registrar egresos
            </Boton>
          ) : undefined
        }
      />
      <Pestanas
        etiqueta="Qué ver"
        className="mb-6"
        opciones={VISTAS}
        valor={vista}
        onCambio={(v) => setParams(v === 'egresos' ? {} : { vista: v })}
      />
      {vista === 'egresos' && <VistaEgresos empresa={empresa} onListo={avisar} />}
      {vista === 'por-pagar' && <VistaFacturasPorPagar empresa={empresa} onListo={avisar} />}
      {vista === 'gastos-fijos' && <VistaGastosFijos empresa={empresa} onListo={avisar} />}
      {registrando && (
        <RegistrarEgresos
          empresaInicial={empresa === 'AMBAS' ? '' : empresa}
          onCerrar={() => setRegistrando(false)}
          onListo={(m) => {
            setRegistrando(false)
            avisar(m)
          }}
        />
      )}
    </>
  )
}

/** La lista de egresos por mes, con el total y el reparto por categoría (E10-1). */
function VistaEgresos({ empresa, onListo }: { empresa: FiltroEmpresa; onListo: (mensaje: string) => void }) {
  const puedeCorregir = usePermiso('egresos.change_egreso')
  const { data: categorias } = useCategoriasEgreso()
  const [mesInicial] = useState(() => hoyLocal().slice(0, 7))
  const [mes, setMes] = useState(mesInicial)
  const [categoria, setCategoria] = useState<number | ''>('')
  const [activo, setActivo] = useState<'true' | 'false' | ''>('true')
  const [texto, setTexto] = useState('')
  const q = useDebounce(texto.trim())
  const [pagina, setPagina] = useState(1)
  const [desde, hasta] = mes ? rangoMes(mes) : ['', '']
  const filtros = { empresa, categoria, desde, hasta, q }
  const lista = useEgresos({ ...filtros, activo, page: pagina })
  const resumen = useResumenEgresos(filtros)
  const [panel, setPanel] = useState<{ egreso?: Egreso } | null>(null)

  function listo(m: string) {
    setPanel(null)
    onListo(m)
  }

  function filtrar<T>(cambiar: (v: T) => void) {
    return (v: T) => {
      setPagina(1)
      cambiar(v)
    }
  }

  const r = resumen.data
  const categoriaElegida = categorias?.find((c) => c.id === categoria)
  return (
    <>
      <BarraFiltros activos={[mes !== mesInicial, categoria, activo !== 'true', texto.trim()].filter(Boolean).length}>
        <CampoTexto
          etiqueta="Mes"
          type="month"
          value={mes}
          onChange={(e) => filtrar(setMes)(e.target.value)}
          nota={mes ? undefined : 'Sin mes: se ven todos.'}
        />
        <CampoSelect
          etiqueta="Categoría"
          opcionVacia="Todas"
          opciones={(categorias ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={String(categoria)}
          onChange={(e) => filtrar(setCategoria)(e.target.value ? Number(e.target.value) : '')}
        />
        <CampoSelect
          etiqueta="Mostrar"
          opcionVacia="Todos"
          opciones={[
            { valor: 'true', etiqueta: 'Vigentes' },
            { valor: 'false', etiqueta: 'Anulados' },
          ]}
          value={activo}
          onChange={(e) => filtrar(setActivo)(e.target.value as typeof activo)}
        />
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Concepto, a quién o referencia"
          value={texto}
          onChange={(e) => filtrar(setTexto)(e.target.value)}
        />
      </BarraFiltros>
      {lista.isError || resumen.isError ? (
        <ErrorCarga
          error={lista.error ?? resumen.error}
          que="los egresos"
          onReintentar={() => Promise.all([lista.refetch(), resumen.refetch()])}
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
            <Tarjeta
              titulo={mes ? 'Salió en el mes' : 'Salió en total'}
              valor={r ? formatoPesos(r.total) : '…'}
              detalle={
                r
                  ? `${r.cantidad} ${r.cantidad === 1 ? 'egreso' : 'egresos'}` +
                    (categoriaElegida ? ` de ${categoriaElegida.nombre.toLowerCase()}` : '') +
                    (r.anulados > 0 ? ` · ${r.anulados} anulado${r.anulados === 1 ? '' : 's'} (no suman)` : '')
                  : undefined
              }
              tono="acento"
            />
            <section
              aria-label="En qué se fue"
              className="rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta"
            >
              <h3 className="mb-2 text-sm font-medium text-tinta-suave">
                En qué se fue{categoria !== '' ? ' (toque de nuevo para ver todas)' : ' (toque una para filtrar)'}
              </h3>
              <BarrasHorizontales
                titulo="Egresos por categoría"
                filas={(r?.por_categoria ?? []).map((c) => ({
                  clave: c.categoria,
                  etiqueta: c.nombre,
                  valor: Number(c.total),
                  texto: formatoPesos(c.total),
                  detalle: `${c.cantidad} ${c.cantidad === 1 ? 'egreso' : 'egresos'}`,
                  color: COLOR_SALIO,
                }))}
                elegida={categoria === '' ? null : categoria}
                onElegir={(f) => filtrar(setCategoria)(categoria === f.clave ? '' : Number(f.clave))}
                vacio={mes ? 'No hay egresos en este mes.' : 'Todavía no hay egresos.'}
              />
            </section>
          </div>
          <Tabla
            titulo="Egresos"
            columnas={COLUMNAS}
            filas={lista.data?.results ?? []}
            claveFila={(e) => e.id}
            cargando={lista.isPending}
            onFilaClick={
              puedeCorregir
                ? (e) => {
                    // Un egreso anulado ya no se corrige: solo se ve en la lista.
                    if (e.activo) setPanel({ egreso: e })
                  }
                : undefined
            }
            vacio={q ? `No hay egresos que coincidan con «${q}».` : 'No hay egresos con estos filtros.'}
          />
          <Paginador pagina={pagina} total={lista.data?.count ?? 0} onCambio={setPagina} />
        </div>
      )}
      {panel && (
        <PanelEgreso
          egreso={panel.egreso}
          empresaInicial={empresa === 'AMBAS' ? '' : empresa}
          onCerrar={() => setPanel(null)}
          onListo={listo}
        />
      )}
    </>
  )
}
