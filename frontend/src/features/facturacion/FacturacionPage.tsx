import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { BarraFiltros } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { Paginador } from '../../components/Paginador'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { PanelMovimientos } from '../cartera/PanelMovimientos'
import { PanelRecaudo } from '../cartera/PanelRecaudo'
import { ESTADOS, textoDias, type Obligacion } from '../cartera/types'
import { hoyLocal, rangoMes } from '../costos/fechas'
import { useEmpresa } from '../empresa/EmpresaContext'
import { useDocumentos } from './api'
import { aObligacion } from './obligacion'
import { PanelDocumento } from './PanelDocumento'
import type { CuentaPorCobrar } from './types'

/** Facturación (E5): las facturas y cuentas de cobro emitidas, por mes, con lo que falta por cobrar de cada una. */
export function FacturacionPage() {
  const { empresa } = useEmpresa()
  const puedeRegistrar = usePermiso('facturacion.add_documentocobro')
  const puedeCobrar = usePermiso('recaudos.add_recaudo')
  const [mesInicial] = useState(() => hoyLocal().slice(0, 7))
  const [mes, setMes] = useState(mesInicial)
  const [estado, setEstado] = useState<'EMITIDO' | 'ANULADO' | ''>('EMITIDO')
  const [texto, setTexto] = useState('')
  const q = useDebounce(texto.trim())
  const [pagina, setPagina] = useState(1)
  const [desde, hasta] = mes ? rangoMes(mes) : ['', '']
  const { data, isPending, isError } = useDocumentos({ empresa, desde, hasta, estado, q, page: pagina })
  const [registrando, setRegistrando] = useState(false)
  const [viendo, setViendo] = useState<Obligacion | null>(null)
  const [cobrando, setCobrando] = useState<{ cliente: { id: number; nombre: string }; documento: number } | null>(null)

  const filas = data?.results ?? []
  const vigentes = filas.filter((d) => d.estado === 'EMITIDO')
  const facturado = sumarDecimales(vigentes.map((d) => d.total))
  const porCobrar = sumarDecimales(vigentes.map((d) => d.saldo))

  function listo(m: string) {
    setRegistrando(false)
    setViendo(null)
    setCobrando(null)
    notificar(m)
  }

  const columnas: Columna<CuentaPorCobrar>[] = [
    {
      clave: 'numero',
      titulo: 'Número',
      render: (d) => (
        <span>
          <strong>{d.numero}</strong>
          <span className="block text-sm text-tinta-suave">{d.tipo_nombre}</span>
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
      titulo: 'Pago',
      render: (d) =>
        d.estado_pago === 'ANULADO' ? (
          <Insignia tono="neutro">Anulada</Insignia>
        ) : (
          <Insignia tono={ESTADOS[d.estado_pago].tono}>{textoDias(d.dias, d.estado_pago)}</Insignia>
        ),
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
      render: (d) => (d.estado === 'ANULADO' ? '—' : <strong>{formatoPesos(d.saldo)}</strong>),
      valorOrden: (d) => Number(d.saldo),
    },
  ]

  return (
    <>
      <EncabezadoPagina
        titulo="Facturación"
        descripcion="Las facturas (ZËO) y cuentas de cobro (JB) emitidas y cuánto falta por cobrar de cada una."
        acciones={
          puedeRegistrar ? (
            <Boton icono="mas" onClick={() => setRegistrando(true)}>
              Registrar una factura
            </Boton>
          ) : undefined
        }
      />
      <BarraFiltros className="grid gap-3 sm:grid-cols-3">
        <CampoTexto
          etiqueta="Mes de emisión"
          type="month"
          value={mes}
          onChange={(e) => {
            setPagina(1)
            setMes(e.target.value)
          }}
        />
        <CampoSelect
          etiqueta="Estado"
          opcionVacia="Todas"
          opciones={[
            { valor: 'EMITIDO', etiqueta: 'Vigentes' },
            { valor: 'ANULADO', etiqueta: 'Anuladas' },
          ]}
          value={estado}
          onChange={(e) => {
            setPagina(1)
            setEstado(e.target.value as typeof estado)
          }}
        />
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Número, cliente o trabajo"
          value={texto}
          onChange={(e) => {
            setPagina(1)
            setTexto(e.target.value)
          }}
        />
      </BarraFiltros>
      {isError ? (
        <Aviso tono="peligro">No se pudieron cargar las facturas. Intente de nuevo.</Aviso>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:max-w-3xl">
            <Tarjeta
              titulo={mes ? 'Facturado en el mes' : 'Facturado'}
              valor={formatoPesos(facturado)}
              detalle={`${vigentes.length} ${vigentes.length === 1 ? 'documento' : 'documentos'} en esta página`}
            />
            <Tarjeta
              titulo="De eso falta por cobrar"
              valor={formatoPesos(porCobrar)}
              tono={aCentavos(porCobrar) > 0n ? 'acento' : 'exito'}
            />
          </div>
          <Tabla
            titulo="Facturas y cuentas de cobro"
            columnas={columnas}
            filas={filas}
            claveFila={(d) => d.id}
            cargando={isPending}
            onFilaClick={(d) => setViendo(aObligacion(d))}
            vacio={mes ? 'No hay facturas en ese mes.' : 'Aún no hay facturas registradas.'}
          />
          <Paginador pagina={pagina} total={data?.count ?? 0} onCambio={setPagina} />
        </div>
      )}
      {registrando && <PanelDocumento onCerrar={() => setRegistrando(false)} onListo={listo} />}
      {viendo && (
        <PanelMovimientos
          obligacion={viendo}
          onCerrar={() => setViendo(null)}
          onPagar={
            puedeCobrar
              ? () => {
                  setCobrando({ cliente: { id: viendo.tercero, nombre: viendo.tercero_nombre }, documento: viendo.id })
                  setViendo(null)
                }
              : undefined
          }
          onListo={listo}
        />
      )}
      {cobrando && (
        <PanelRecaudo
          cliente={cobrando.cliente}
          documento={cobrando.documento}
          onCerrar={() => setCobrando(null)}
          onListo={listo}
        />
      )}
    </>
  )
}
