import { useState } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { BarrasHorizontales } from '../../components/graficos/BarrasHorizontales'
import { GraficoDona } from '../../components/graficos/GraficoDona'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { PanelLateral } from '../../components/PanelLateral'
import { Pestanas } from '../../components/Pestanas'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { PanelPago } from '../costos/PanelPago'
import { PagarFacturaEgreso } from '../egresos/PagarFacturaEgreso'
import { useEmpresa } from '../empresa/EmpresaContext'
import { SelectorProveedor } from '../proveedores/SelectorProveedor'
import { useLadoCartera } from './api'
import type { FiltrosCartera } from './filtros'
import { fraseLado } from './frases'
import { PanelMovimientos } from './PanelMovimientos'
import { PanelRecaudo } from './PanelRecaudo'
import {
  COLOR_LADO,
  COLOR_RANGO,
  claveObligacion,
  ESTADOS,
  TEXTOS_LADO,
  textoDias,
  type EstadoObligacion,
  type Lado,
  type Obligacion,
  type Orden,
  type Tercero,
} from './types'

interface Props {
  lado: Lado
  filtros: FiltrosCartera
  cambiar: (cambios: Record<string, string | number | null>) => void
  onListo: (mensaje: string) => void
}

const ORDENES: { valor: Orden; etiqueta: string }[] = [
  { valor: 'valor', etiqueta: 'Mayor valor' },
  { valor: 'antiguedad', etiqueta: 'Más antiguo' },
  { valor: 'vencimiento', etiqueta: 'Vence primero' },
]

const num = (s: string) => Number(s)

/** Por cobrar o por pagar: tarjetas, estado, edades, ranking y la lista. Todo responde a los mismos filtros. */
export function VistaLado({ lado, filtros: f, cambiar, onListo }: Props) {
  const { empresa } = useEmpresa()
  const { data, isPending, isError, error: errorCarga, refetch, isFetching } = useLadoCartera(lado, empresa, f)
  const t = TEXTOS_LADO[lado]
  const puedeRegistrar = usePermiso(lado === 'COBRAR' ? 'recaudos.add_recaudo' : 'costos.add_pagoproveedor')
  const puedePagarEgresos = usePermiso('egresos.add_egreso')
  const [viendo, setViendo] = useState<Obligacion | null>(null)
  /** Factura de Egresos que se está pagando (se paga con un egreso, no con un pago a proveedor de costos). */
  const [pagandoFactura, setPagandoFactura] = useState<number | null>(null)
  const [pagando, setPagando] = useState<{ tercero: { id: number; nombre: string } | null; documento?: number } | null>(
    null,
  )
  /** Ver solo los costos «por confirmar» (B-9). */
  const [soloPorConfirmar, setSoloPorConfirmar] = useState(false)

  if (isError) return <ErrorCarga error={errorCarga} que="la cartera" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />

  const tot = data.totales
  const pagados = f.estado === 'PAGADO'
  const porciones = (['VENCIDO', 'POR_VENCER', 'AL_DIA', 'SIN_FECHA'] as const).map((e) => ({
    clave: e,
    etiqueta: ESTADOS[e].etiqueta,
    valor: num(
      tot[e === 'VENCIDO' ? 'vencido' : e === 'POR_VENCER' ? 'por_vencer' : e === 'AL_DIA' ? 'al_dia' : 'sin_fecha'],
    ),
    color:
      e === 'VENCIDO'
        ? 'var(--color-peligro)'
        : e === 'POR_VENCER'
          ? 'var(--color-alerta)'
          : e === 'AL_DIA'
            ? COLOR_LADO[lado]
            : 'var(--color-dato-suave)',
  }))
  const terceros = data.terceros.slice(0, 8)
  const porConfirmar = tot.por_confirmar_cantidad ?? 0
  const filas = soloPorConfirmar && porConfirmar > 0 ? data.items.filter((o) => o.por_confirmar) : data.items

  function elegirTercero(x: Tercero) {
    cambiar(
      f.tercero === x.tercero
        ? { tercero: null, tercero_nombre: null }
        : { tercero: x.tercero, tercero_nombre: x.nombre },
    )
  }

  function abrirPago(tercero: { id: number; nombre: string } | null, documento?: number) {
    setViendo(null)
    setPagando({ tercero, documento })
  }

  const columnas: Columna<Obligacion>[] = [
    {
      clave: 'documento',
      titulo: lado === 'COBRAR' ? 'Factura' : 'Qué se debe',
      render: (o) => (
        <span>
          <strong>{lado === 'COBRAR' ? o.documento : o.descripcion}</strong>
          {o.por_confirmar && (
            <span className="ml-2">
              <Insignia tono="alerta">Por confirmar</Insignia>
            </span>
          )}
          <span className="block text-sm text-tinta-suave">
            {lado === 'COBRAR'
              ? o.proyecto_referencia
              : [
                  o.origen === 'EGRESO' ? `Gasto de la empresa · ${o.proyecto_referencia}` : o.proyecto_referencia,
                  o.documento && `N.º ${o.documento}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
            {empresa === 'AMBAS' ? ` · ${o.empresa === 'ZEO' ? 'ZËO' : 'JB'}` : ''}
          </span>
        </span>
      ),
      valorOrden: (o) => o.documento || o.descripcion,
    },
    {
      clave: 'tercero',
      titulo: t.tercero,
      render: (o) => o.tercero_nombre,
      valorOrden: (o) => o.tercero_nombre,
    },
    {
      clave: 'vence',
      titulo: '¿Cuándo?',
      render: (o) => (
        <span>
          <Insignia tono={ESTADOS[o.estado].tono}>{textoDias(o.dias, o.estado)}</Insignia>
          <span className="block text-sm text-tinta-suave">
            {o.vencimiento ? formatoFecha(o.vencimiento) : 'Sin fecha'}
          </span>
        </span>
      ),
      valorOrden: (o) => o.dias ?? -9999,
    },
    {
      clave: 'total',
      titulo: 'Valor',
      alinear: 'derecha',
      render: (o) => formatoPesos(o.total),
      valorOrden: (o) => num(o.total),
    },
    {
      clave: 'saldo',
      titulo: pagados ? 'Pagado' : t.saldo,
      alinear: 'derecha',
      render: (o) => (
        <span>
          <strong>{formatoPesos(pagados ? o.pagado : o.saldo)}</strong>
          {!pagados && aCentavos(o.pagado) > 0n && (
            <span className="block text-sm text-tinta-suave">abonó {formatoPesos(o.pagado)}</span>
          )}
        </span>
      ),
      valorOrden: (o) => num(o.saldo),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-lg" aria-live="polite">
          {pagados ? `Mostrando lo ya pagado (${data.items.length}).` : fraseLado(lado, tot, data.dias_por_vencer)}
        </p>
        {puedeRegistrar && (
          <Boton onClick={() => abrirPago(f.tercero ? { id: f.tercero, nombre: f.terceroNombre } : null)}>
            {lado === 'COBRAR' ? 'Registrar pago de un cliente' : 'Pagar a un proveedor'}
          </Boton>
        )}
      </div>

      {lado === 'PAGAR' && porConfirmar > 0 && !pagados && (
        <Aviso
          tono="alerta"
          titulo={`${porConfirmar === 1 ? '1 costo' : `${porConfirmar} costos`} por confirmar (${formatoPesos(tot.por_confirmar ?? '0')})`}
        >
          <p>
            El Excel los daba por pagados, pero no hay un pago que lo pruebe. No suman en lo que se debe hasta que los
            revise.
          </p>
          <Boton variante="enlace" onClick={() => setSoloPorConfirmar((v) => !v)}>
            {soloPorConfirmar ? 'Ver todo' : 'Revisarlos'}
          </Boton>
        </Aviso>
      )}

      <div className={`grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 ${isFetching ? 'opacity-70' : ''}`}>
        <Tarjeta
          titulo={lado === 'COBRAR' ? 'Le deben' : 'Usted debe'}
          valor={formatoPesos(tot.saldo)}
          tono="acento"
          detalle={`${tot.cantidad} ${tot.cantidad === 1 ? t.documento : t.documentos} · ${tot.terceros} ${tot.terceros === 1 ? t.tercero.toLowerCase() : t.terceros}`}
        />
        <Tarjeta
          titulo="Vencido"
          valor={formatoPesos(tot.vencido)}
          tono={aCentavos(tot.vencido) > 0n ? 'peligro' : 'neutro'}
          detalle={
            tot.vencidos
              ? `${tot.vencidos} ${tot.vencidos === 1 ? `${t.documento} pasó` : `${t.documentos} pasaron`} la fecha`
              : 'Nada vencido'
          }
        />
        <Tarjeta
          titulo={`Vence en ${data.dias_por_vencer} días`}
          valor={formatoPesos(tot.por_vencer)}
          tono={aCentavos(tot.por_vencer) > 0n ? 'alerta' : 'neutro'}
        />
        <Tarjeta
          titulo={lado === 'COBRAR' ? 'Al día' : 'Al día y sin fecha'}
          valor={formatoPesos(lado === 'COBRAR' ? tot.al_dia : String(num(tot.al_dia) + num(tot.sin_fecha)))}
          detalle={
            lado === 'PAGAR' && aCentavos(tot.sin_fecha) > 0n
              ? `${formatoPesos(tot.sin_fecha)} sin fecha acordada`
              : undefined
          }
        />
      </div>

      {/* Sin nada pendiente, los gráficos solo mostraban ceros: se ocultan y quedan las cifras y la lista. */}
      {tot.cantidad > 0 && (
        <>
          <div className="grid gap-6 xl:grid-cols-2">
            <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Estado">
              <h2 className="mb-3 font-semibold">¿En qué estado está?</h2>
              <GraficoDona
                titulo={`Estado de lo ${lado === 'COBRAR' ? 'que le deben' : 'que debe'}`}
                porciones={porciones}
                formato={formatoPesos}
                centro={formatoPesos(tot.saldo)}
                elegida={f.estado || null}
                onElegir={(e) => cambiar({ estado: f.estado === e ? null : (e as EstadoObligacion) })}
              />
            </section>
            <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Edades">
              <div className="mb-3 flex items-center gap-1">
                <h2 className="font-semibold">¿Hace cuánto está vencido?</h2>
                <Ayuda sobre="¿Hace cuánto está vencido?">Toque un rango para ver solo esos.</Ayuda>
              </div>
              <BarrasHorizontales
                titulo="Saldo por días de mora"
                filas={data.edades.map((e) => ({
                  clave: e.codigo,
                  etiqueta: e.etiqueta,
                  valor: num(e.saldo),
                  texto: formatoPesos(e.saldo),
                  detalle: e.cantidad ? `${e.cantidad} ${e.cantidad === 1 ? t.documento : t.documentos}` : undefined,
                  color: COLOR_RANGO[e.codigo],
                }))}
                elegida={f.rango || null}
                onElegir={(x) => cambiar({ rango: f.rango === x.clave ? null : String(x.clave) })}
              />
            </section>
          </div>

          <section className="rounded-xl border border-borde bg-superficie p-5" aria-label={`Ranking de ${t.terceros}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">
                {lado === 'COBRAR' ? 'Los clientes que más deben' : 'A quién se le debe más'}
              </h2>
              <Pestanas
                variante="filtro"
                etiqueta="Ordenar por"
                opciones={ORDENES}
                valor={f.orden}
                onCambio={(o) => cambiar({ orden: o === 'valor' ? null : o })}
              />
            </div>
            <BarrasHorizontales
              titulo={`Ranking de ${t.terceros}`}
              vacio={`No hay ${t.terceros} con saldo.`}
              filas={terceros.map((x) => ({
                clave: x.tercero,
                etiqueta: x.nombre,
                valor: num(x.saldo),
                texto: formatoPesos(x.saldo),
                color: COLOR_LADO[lado],
                detalle: [
                  `${x.documentos} ${x.documentos === 1 ? t.documento : t.documentos}`,
                  aCentavos(x.vencido) > 0n ? `${formatoPesos(x.vencido)} vencido` : null,
                  x.dias_max !== null && x.dias_max > 0 ? `hasta ${x.dias_max} días de mora` : null,
                  f.orden === 'antiguedad' ? `el más antiguo de hace ${x.antiguedad_max} días` : null,
                  f.orden === 'vencimiento' && x.proximo_vencimiento
                    ? `vence el ${formatoFecha(x.proximo_vencimiento)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
              }))}
              elegida={f.tercero}
              onElegir={(x) => {
                const elegido = data.terceros.find((y) => y.tercero === x.clave)
                if (elegido) elegirTercero(elegido)
              }}
            />
            {data.terceros.length > terceros.length && (
              <p className="mt-2 text-sm text-tinta-suave">
                Y {data.terceros.length - terceros.length} {t.terceros} más en la lista de abajo.
              </p>
            )}
          </section>
        </>
      )}

      <section aria-label="Detalle" className="space-y-3">
        <h2 className="font-semibold">
          {soloPorConfirmar && porConfirmar > 0
            ? 'Costos por confirmar'
            : f.tercero
              ? `${t.titulo} · ${f.terceroNombre}`
              : lado === 'COBRAR'
                ? 'Facturas por cobrar'
                : 'Lo que se debe a proveedores'}
        </h2>
        <Tabla
          titulo={t.titulo}
          columnas={columnas}
          filas={filas}
          claveFila={claveObligacion}
          onFilaClick={setViendo}
          vacio={
            lado === 'COBRAR' ? (
              <span>
                No hay facturas con estos filtros.{' '}
                <Link to="/facturacion" className="text-acento hover:underline">
                  Ir a facturación
                </Link>
              </span>
            ) : (
              'No se debe nada con estos filtros.'
            )
          }
        />
      </section>

      {viendo && (
        <PanelMovimientos
          obligacion={viendo}
          onCerrar={() => setViendo(null)}
          onPagar={
            viendo.origen === 'EGRESO'
              ? puedePagarEgresos
                ? () => {
                    setViendo(null)
                    setPagandoFactura(viendo.id)
                  }
                : undefined
              : puedeRegistrar
                ? () => abrirPago({ id: viendo.tercero, nombre: viendo.tercero_nombre }, viendo.id)
                : undefined
          }
          onListo={(m) => {
            setViendo(null)
            onListo(m)
          }}
        />
      )}
      {pagandoFactura !== null && (
        <PagarFacturaEgreso
          id={pagandoFactura}
          onCerrar={() => setPagandoFactura(null)}
          onListo={(m) => {
            setPagandoFactura(null)
            onListo(m)
          }}
        />
      )}
      {pagando && lado === 'COBRAR' && (
        <PanelRecaudo
          cliente={pagando.tercero}
          documento={pagando.documento}
          onCerrar={() => setPagando(null)}
          onListo={(m) => {
            setPagando(null)
            onListo(m)
          }}
        />
      )}
      {pagando && lado === 'PAGAR' && (
        <PanelPagoProveedor
          proveedor={pagando.tercero}
          onCerrar={() => setPagando(null)}
          onListo={(m) => {
            setPagando(null)
            onListo(m)
          }}
        />
      )}
    </div>
  )
}

/** Pagar a un proveedor: si no viene elegido, se elige primero (reusa el panel de pagos de costos, E4-2). */
function PanelPagoProveedor({
  proveedor,
  onCerrar,
  onListo,
}: {
  proveedor: { id: number; nombre: string } | null
  onCerrar: () => void
  onListo: (m: string) => void
}) {
  const [elegido, setElegido] = useState(proveedor)
  if (elegido) return <PanelPago proveedor={elegido} onCerrar={onCerrar} onListo={onListo} />
  return <ElegirProveedor onElegir={setElegido} onCerrar={onCerrar} />
}

function ElegirProveedor({
  onElegir,
  onCerrar,
}: {
  onElegir: (p: { id: number; nombre: string }) => void
  onCerrar: () => void
}) {
  return (
    <PanelLateral abierto titulo="Pagar a un proveedor" subtitulo="¿A quién le va a pagar?" onCerrar={onCerrar}>
      <SelectorProveedor valor={null} onCambio={(p) => p && onElegir({ id: p.id, nombre: p.nombre })} />
    </PanelLateral>
  )
}
