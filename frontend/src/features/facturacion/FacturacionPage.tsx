import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { BarraFiltros } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { notificar } from '../../components/notificar'
import { Paginador } from '../../components/Paginador'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { TAMANO_PAGINA } from '../../api/tipos'
import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { PanelRecaudo } from '../cartera/PanelRecaudo'
import { PERIODOS, rangoPeriodo, type Periodo } from '../cartera/filtros'
import { useClientes } from '../clientes/api'
import { hoyLocal } from '../costos/fechas'
import { useEmpresa } from '../empresa/EmpresaContext'
import { useDocumentos } from './api'
import { DetalleFactura, type ModoDetalle } from './DetalleFactura'
import { BarraCobro, EtiquetaEstadoFactura } from './EtiquetaFactura'
import {
  FILTROS_ESTADO,
  MAXIMO_EN_CLIENTE,
  consultaDeFiltro,
  estadoFactura,
  porcentajeCobrado,
  textoVencimiento,
  type FiltroEstado,
} from './estadoFactura'
import { RegistrarFacturas } from './RegistrarFacturas'
import type { CuentaPorCobrar } from './types'

const NOMBRE_EMPRESA = { ZEO: 'ZËO', JB: 'JB' } as const
type Cliente = { id: number; nombre: string }

/**
 * Facturación (E5, T-64): las facturas y cuentas de cobro con su estado de un vistazo. Tocar una fila abre su
 * detalle al lado sin salir de la lista; «Registrar pago» está en cada fila y en el detalle.
 */
export function FacturacionPage() {
  const { empresa } = useEmpresa()
  const puedeRegistrar = usePermiso('facturacion.add_documentocobro')
  const puedeCobrar = usePermiso('recaudos.add_recaudo')
  const puedeAnular = usePermiso('facturacion.delete_documentocobro')
  const [hoy] = useState(hoyLocal)
  const [filtro, setFiltro] = useState<FiltroEstado>('TODAS')
  const [periodo, setPeriodo] = useState<Periodo>('mes')
  const [fechas, setFechas] = useState({ desde: '', hasta: '' })
  const [cliente, setCliente] = useState<Cliente | null>(null)
  const [texto, setTexto] = useState('')
  const q = useDebounce(texto.trim())
  const [pagina, setPagina] = useState(1)
  const [registrando, setRegistrando] = useState(false)
  const [abierta, setAbierta] = useState<{ factura: CuentaPorCobrar; modo: ModoDetalle } | null>(null)
  const [varias, setVarias] = useState<Cliente | null>(null)

  const [desde, hasta] = periodo === 'personalizado' ? [fechas.desde, fechas.hasta] : rangoPeriodo(periodo, hoy)
  const consulta = consultaDeFiltro(filtro)
  const { data, isPending, isError, error: errorCarga, refetch } = useDocumentos({
    empresa,
    desde,
    hasta,
    estado: consulta.estado,
    con_saldo: consulta.con_saldo,
    cliente: cliente?.id ?? '',
    q,
    page: consulta.enCliente ? 1 : pagina,
    page_size: consulta.enCliente ? MAXIMO_EN_CLIENTE : undefined,
  })

  const recibidas = data?.results ?? []
  const filtradas = consulta.enCliente ? recibidas.filter((d) => estadoFactura(d) === filtro) : recibidas
  const filas = consulta.enCliente ? filtradas.slice((pagina - 1) * TAMANO_PAGINA, pagina * TAMANO_PAGINA) : filtradas
  const total = consulta.enCliente ? filtradas.length : (data?.count ?? 0)
  const recortado = consulta.enCliente && (data?.count ?? 0) > MAXIMO_EN_CLIENTE
  const vigentes = filtradas.filter((d) => d.estado === 'EMITIDO')
  const facturado = sumarDecimales(vigentes.map((d) => d.total))
  const porCobrar = sumarDecimales(vigentes.map((d) => d.saldo))
  const vencidas = vigentes.filter((d) => estadoFactura(d) === 'VENCIDA')
  const vencido = sumarDecimales(vencidas.map((d) => d.saldo))
  const parcial = !consulta.enCliente && total > filas.length

  /** Cambia un filtro y vuelve a la primera página. */
  function filtrar(cambio: () => void) {
    setPagina(1)
    cambio()
  }

  const sePuedeCobrar = (d: CuentaPorCobrar) => puedeCobrar && d.estado === 'EMITIDO' && aCentavos(d.saldo) > 0n

  const columnas: Columna<CuentaPorCobrar>[] = [
    {
      clave: 'numero',
      titulo: 'Factura',
      render: (d) => (
        <span>
          <strong>{d.numero}</strong>
          <span className="block text-sm text-tinta-suave">
            {d.tipo_nombre} · {NOMBRE_EMPRESA[d.empresa_codigo]}
          </span>
        </span>
      ),
      valorOrden: (d) => d.numero,
    },
    {
      clave: 'cliente',
      titulo: 'Cliente y trabajo',
      render: (d) => (
        <span>
          {d.cliente_nombre}
          <span className="block text-sm text-tinta-suave">{d.proyecto_referencia || d.proyecto_descripcion}</span>
        </span>
      ),
      valorOrden: (d) => d.cliente_nombre,
    },
    { clave: 'fecha', titulo: 'Emitida', render: (d) => formatoFecha(d.fecha_emision), valorOrden: (d) => d.fecha_emision },
    {
      clave: 'estado',
      titulo: 'Estado',
      render: (d) => {
        const estado = estadoFactura(d)
        const vence = textoVencimiento(d, estado)
        return (
          <span className="inline-flex flex-col items-end gap-0.5 sm:items-start">
            <EtiquetaEstadoFactura estado={estado} />
            {vence && <span className="text-sm whitespace-nowrap text-tinta-suave">{vence}</span>}
          </span>
        )
      },
      valorOrden: (d) => ['VENCIDA', 'ABONADA', 'PENDIENTE', 'PAGADA', 'ANULADA'].indexOf(estadoFactura(d)),
    },
    {
      clave: 'total',
      titulo: 'Total',
      alinear: 'derecha',
      render: (d) => (d.estado === 'ANULADO' ? <s className="text-tinta-suave">{formatoPesos(d.total)}</s> : formatoPesos(d.total)),
      valorOrden: (d) => Number(d.total),
    },
    {
      clave: 'saldo',
      titulo: 'Falta por cobrar',
      alinear: 'derecha',
      render: (d) =>
        d.estado === 'ANULADO' ? (
          '—'
        ) : (
          <span className="inline-block min-w-28">
            <strong>{formatoPesos(d.saldo)}</strong>
            <BarraCobro porcentaje={porcentajeCobrado(d)} className="mt-1.5" />
          </span>
        ),
      valorOrden: (d) => Number(d.saldo),
    },
    {
      clave: 'acciones',
      titulo: 'Acciones',
      alinear: 'derecha',
      render: (d) =>
        sePuedeCobrar(d) ? (
          <Boton
            variante="secundario"
            tamano="sm"
            icono="mas"
            aria-label={`Registrar pago de ${d.numero}`}
            className="whitespace-nowrap"
            onClick={(e) => {
              e.stopPropagation()
              setAbierta({ factura: d, modo: 'pago' })
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            Registrar pago
          </Boton>
        ) : null,
    },
  ]

  return (
    <>
      <EncabezadoPagina
        titulo="Facturación"
        descripcion="Las facturas (ZËO) y cuentas de cobro (JB), su estado y cuánto falta por cobrar. Toque una fila para ver todo el detalle."
        acciones={
          puedeRegistrar ? (
            <Boton icono="mas" onClick={() => setRegistrando(true)}>
              Registrar facturas
            </Boton>
          ) : undefined
        }
      />

      <div role="group" aria-label="Estado de las facturas" className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {FILTROS_ESTADO.map((f) => (
          <button
            key={f.valor}
            type="button"
            aria-pressed={filtro === f.valor}
            onClick={() => filtrar(() => setFiltro(f.valor))}
            className={`min-h-10 shrink-0 rounded-full border px-4 text-[0.9375rem] font-medium whitespace-nowrap transition-colors duration-150 ${
              filtro === f.valor
                ? 'border-tinta bg-tinta text-sobre-acento'
                : 'border-borde bg-superficie text-tinta-suave hover:border-tinta hover:text-tinta'
            }`}
          >
            {f.etiqueta}
          </button>
        ))}
      </div>

      <BarraFiltros
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        pie={
          periodo === 'personalizado' ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
              <CampoFecha etiqueta="Desde" valor={fechas.desde} onCambio={(v) => filtrar(() => setFechas((x) => ({ ...x, desde: v })))} />
              <CampoFecha etiqueta="Hasta" valor={fechas.hasta} onCambio={(v) => filtrar(() => setFechas((x) => ({ ...x, hasta: v })))} />
            </div>
          ) : undefined
        }
      >
        <CampoSelect
          etiqueta="Emitidas en"
          opciones={PERIODOS}
          value={periodo}
          onChange={(e) => filtrar(() => setPeriodo(e.target.value as Periodo))}
        />
        <FiltroCliente cliente={cliente} onCambio={(c) => filtrar(() => setCliente(c))} />
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Número, cliente o trabajo"
          value={texto}
          onChange={(e) => filtrar(() => setTexto(e.target.value))}
        />
      </BarraFiltros>

      {isError ? (
        <ErrorCarga error={errorCarga} que="las facturas" onReintentar={refetch} />
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-3 gap-2 rounded-xl border border-borde bg-superficie p-3 text-center sm:hidden">
            <CifraCorta titulo="Facturado" valor={facturado} />
            <CifraCorta titulo="Falta" valor={porCobrar} />
            <CifraCorta titulo="Vencido" valor={vencido} />
          </dl>
          <div className="hidden gap-4 sm:grid sm:grid-cols-3">
            <Tarjeta
              titulo="Facturado"
              valor={formatoPesos(facturado)}
              detalle={`${vigentes.length} ${vigentes.length === 1 ? 'documento' : 'documentos'}${parcial ? ' en esta página' : ''}`}
            />
            <Tarjeta titulo="Falta por cobrar" valor={formatoPesos(porCobrar)} tono={aCentavos(porCobrar) > 0n ? 'acento' : 'exito'} />
            <Tarjeta
              titulo="Vencido"
              valor={formatoPesos(vencido)}
              detalle={vencidas.length === 0 ? 'Nada vencido' : `${vencidas.length} ${vencidas.length === 1 ? 'factura' : 'facturas'}`}
            />
          </div>
          {recortado && (
            <Aviso tono="alerta">
              Se revisaron las {MAXIMO_EN_CLIENTE} facturas más recientes del periodo. Elija un periodo más corto para ver
              todas.
            </Aviso>
          )}
          <Tabla
            titulo="Facturas y cuentas de cobro"
            columnas={columnas}
            filas={filas}
            claveFila={(d) => d.id}
            cargando={isPending}
            onFilaClick={(d) => setAbierta({ factura: d, modo: 'detalle' })}
            vacio={
              filtro === 'TODAS' && !cliente && !q
                ? periodo === 'todo'
                  ? 'Aún no hay facturas registradas.'
                  : 'No hay facturas en ese periodo.'
                : 'Ninguna factura coincide con los filtros.'
            }
          />
          <Paginador pagina={pagina} total={total} onCambio={setPagina} />
        </div>
      )}

      {registrando && (
        <RegistrarFacturas
          onCerrar={() => setRegistrando(false)}
          onListo={(m) => {
            setRegistrando(false)
            notificar(m)
          }}
        />
      )}
      {abierta && (
        <DetalleFactura
          key={`${abierta.factura.id}-${abierta.modo}`}
          factura={abierta.factura}
          modoInicial={abierta.modo}
          puedeCobrar={puedeCobrar}
          puedeAnular={puedeAnular}
          onCerrar={() => setAbierta(null)}
          onVarias={(c) => {
            setAbierta(null)
            setVarias(c)
          }}
          onAnulada={(m) => {
            setAbierta(null)
            notificar(m)
          }}
        />
      )}
      {varias && (
        <PanelRecaudo
          cliente={varias}
          onCerrar={() => setVarias(null)}
          onListo={(m) => {
            setVarias(null)
            notificar(m)
          }}
        />
      )}
    </>
  )
}

/** Cifra pequeña para el celular (las tarjetas grandes empujan la lista hacia abajo). */
function CifraCorta({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-tinta-suave">{titulo}</dt>
      <dd className="truncate text-[0.9375rem] font-semibold tabular-nums">{formatoPesos(valor)}</dd>
    </div>
  )
}

/** Filtro por cliente: busca en el servidor; no crea clientes. */
function FiltroCliente({ cliente, onCambio }: { cliente: Cliente | null; onCambio: (c: Cliente | null) => void }) {
  const [texto, setTexto] = useState('')
  const search = useDebounce(texto.trim())
  const { data, isFetching } = useClientes({ search })
  return (
    <SelectorBuscable
      etiqueta="Cliente"
      placeholder="Todos los clientes"
      opciones={(data?.results ?? []).map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
      valor={cliente?.id ?? null}
      etiquetaValor={cliente?.nombre}
      cargando={isFetching}
      onBuscar={setTexto}
      onCambio={(v, opcion) => onCambio(v === null ? null : { id: Number(v), nombre: opcion?.etiqueta ?? '' })}
    />
  )
}
