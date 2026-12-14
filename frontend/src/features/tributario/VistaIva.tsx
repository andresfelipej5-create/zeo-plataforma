import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { PanelLateral } from '../../components/PanelLateral'
import { Pestanas } from '../../components/Pestanas'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useIva, usePermisosTributario, useRepartoIva, useRevisarCompra } from './api'
import { Desglose, PorValidar, Seccion } from './comunes'
import type { Rango } from './filtros'
import { ESTADO_COMPRA, GLOSARIO, textoTarifa } from './textos'
import type { CompraIva, DatosIva, EstadoCompra, PagoIva } from './types'

type Sub = 'cuenta' | 'generado' | 'recibido' | 'por_cobrar' | 'compras'

const MODOS = {
  PROPORCIONAL: 'Proporcional',
  IVA_PRIMERO: 'Primero el IVA',
  IVA_AL_FINAL: 'El IVA al final',
} as const

export function VistaIva({ empresa, rango }: { empresa: CodigoEmpresa; rango: Rango }) {
  const { data, isPending, isError, error, refetch, isFetching } = useIva(empresa, rango)
  const [sub, setSub] = useState<Sub>('cuenta')
  if (isError) return <ErrorCarga error={error} que="el IVA" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />
  if (!data.aplica) {
    return (
      <Aviso tono="neutro" titulo="Esta empresa no es responsable de IVA">
        Tus facturas no cobran IVA, así que no hay IVA que declarar. Si eso cambió, actualízalo en «Mi perfil».
      </Aviso>
    )
  }
  const d = data.descontable
  return (
    <div className={`space-y-5 ${isFetching ? 'opacity-80' : ''}`}>
      {data.periodicidad_supuesta && (
        <Aviso tono="alerta" titulo="Periodicidad de IVA sin confirmar">
          Mientras no la confirmes en «Mi perfil», mostramos los periodos como bimestrales.
        </Aviso>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Tarjeta titulo="IVA generado" valor={formatoPesos(data.generado.iva)} detalle={`Ventas gravadas ${formatoPesos(data.generado.base_gravada)}`} />
        <Tarjeta titulo="IVA ya recibido" valor={formatoPesos(data.recaudado.iva)} detalle="Con los pagos de tus clientes" />
        <Tarjeta titulo="IVA por cobrar (hoy)" valor={formatoPesos(data.por_recaudar.iva_pendiente)} tono={Number(data.por_recaudar.iva_pendiente) > 0 ? 'alerta' : 'neutro'} detalle="Se declara aunque no te hayan pagado" />
        <Tarjeta titulo="IVA descontable validado" valor={formatoPesos(d.procedente)} tono="exito" detalle={`${formatoPesos(Number(d.potencial) + Number(d.pendiente))} por revisar`} />
      </div>

      <Pestanas
        etiqueta="Detalle del IVA"
        variante="filtro"
        valor={sub}
        onCambio={setSub}
        opciones={[
          { valor: 'cuenta', etiqueta: 'Cuenta por periodo' },
          { valor: 'generado', etiqueta: 'Generado', conteo: data.generado.documentos.length },
          { valor: 'recibido', etiqueta: 'Recibido', conteo: data.recaudado.pagos.length },
          { valor: 'por_cobrar', etiqueta: 'Por cobrar', conteo: data.por_recaudar.documentos.length },
          { valor: 'compras', etiqueta: 'Compras', conteo: d.facturas.length },
        ]}
      />

      {sub === 'cuenta' && <Cuenta data={data} />}
      {sub === 'generado' && <Generado data={data} />}
      {sub === 'recibido' && <Recibido data={data} empresa={empresa} />}
      {sub === 'por_cobrar' && (
        <Seccion titulo="IVA de facturas sin cobrar" ayuda={GLOSARIO.iva_por_cobrar}>
          <Tabla
            titulo="Facturas con saldo"
            filas={data.por_recaudar.documentos}
            claveFila={(f) => f.id}
            vacio="Todas tus facturas con IVA están cobradas."
            columnas={[
              { clave: 'doc', titulo: 'Factura', render: (f) => <Doc numero={f.numero} cliente={f.cliente} fecha={f.fecha} /> },
              { clave: 'venc', titulo: 'Vence', render: (f) => formatoFecha(f.vencimiento), valorOrden: (f) => f.vencimiento },
              { clave: 'saldo', titulo: 'Saldo', alinear: 'derecha', render: (f) => formatoPesos(f.saldo), valorOrden: (f) => Number(f.saldo) },
              { clave: 'iva', titulo: 'IVA sin recibir', alinear: 'derecha', render: (f) => formatoPesos(f.iva_pendiente), valorOrden: (f) => Number(f.iva_pendiente) },
            ]}
          />
        </Seccion>
      )}
      {sub === 'compras' && <Compras data={data} empresa={empresa} />}
    </div>
  )
}

function Doc({ numero, cliente, fecha }: { numero: string; cliente: string; fecha: string }) {
  return (
    <span className="block">
      <span className="block font-medium">{numero}</span>
      <span className="block text-sm text-tinta-suave">
        {cliente} · {formatoFecha(fecha)}
      </span>
    </span>
  )
}

function Cuenta({ data }: { data: DatosIva }) {
  if (data.periodos.length === 0) return <p className="text-tinta-suave">No hay periodos de IVA en estas fechas.</p>
  // Los periodos sin ningún movimiento se resumen en una línea (pantalla limpia).
  const conMovimiento = data.periodos.filter((p) =>
    [p.generado, p.descontable_validado, p.descontable_por_revisar, p.retenciones_iva, p.ajuste].some((v) => Number(v) !== 0),
  )
  const vacios = data.periodos.length - conMovimiento.length
  return (
    <div className="space-y-3">
    {vacios > 0 && (
      <p className="text-sm text-tinta-suave">
        {vacios === 1 ? '1 periodo' : `${vacios} periodos`} sin facturas, compras ni ajustes:{' '}
        {data.periodos.filter((p) => !conMovimiento.includes(p)).map((p) => p.periodo.nombre).join(', ')}.
      </p>
    )}
    <div className="grid gap-4 xl:grid-cols-2">
      {conMovimiento.map((p) => (
        <Seccion
          key={p.periodo.inicio}
          titulo={p.periodo.nombre}
          ayuda={GLOSARIO.iva_estimado}
          acciones={p.por_validar ? <PorValidar /> : undefined}
        >
          <p className="mb-3">
            {Number(p.a_pagar) > 0 ? (
              <>
                Estimado por pagar: <strong className="text-lg tabular-nums">{formatoPesos(p.a_pagar)}</strong>
              </>
            ) : Number(p.saldo_a_favor) > 0 ? (
              <>
                Saldo a favor estimado: <strong className="text-lg tabular-nums">{formatoPesos(p.saldo_a_favor)}</strong>
              </>
            ) : (
              'Sin IVA por pagar en este periodo.'
            )}
          </p>
          <Desglose componentes={p.componentes} />
          {p.motivos.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-tinta-suave">
              {p.motivos.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {p.reglas.length > 0 && (
            <p className="mt-2 text-sm text-tinta-suave">
              Regla usada: {p.reglas.map((r) => `${r.nombre} (${r.fuente.replace(/\.$/, '')})`).join('; ')}.
            </p>
          )}
        </Seccion>
      ))}
    </div>
    </div>
  )
}

function Generado({ data }: { data: DatosIva }) {
  const g = data.generado
  return (
    <div className="space-y-4">
      {g.por_tarifa.length > 1 && (
        <p className="text-tinta-suave">
          {g.por_tarifa.map((t) => `${textoTarifa(t.tarifa)}: ${formatoPesos(t.iva)} (${t.cantidad})`).join(' · ')}
        </p>
      )}
      <Seccion titulo="Facturas emitidas" ayuda={GLOSARIO.iva_generado}>
        <Tabla
          titulo="IVA generado"
          filas={g.documentos}
          claveFila={(f) => f.id}
          vacio="No hay facturas con IVA en estas fechas."
          columnas={[
            { clave: 'doc', titulo: 'Documento', render: (f) => <Doc numero={f.numero} cliente={f.cliente} fecha={f.fecha} /> },
            { clave: 'base', titulo: 'Antes de IVA', alinear: 'derecha', render: (f) => formatoPesos(f.subtotal), valorOrden: (f) => Number(f.subtotal), total: () => formatoPesos(g.ventas) },
            { clave: 'tarifa', titulo: 'Tarifa', alinear: 'derecha', render: (f) => textoTarifa(f.tarifa) },
            { clave: 'iva', titulo: 'IVA', alinear: 'derecha', render: (f) => formatoPesos(f.iva), valorOrden: (f) => Number(f.iva), total: () => formatoPesos(g.iva) },
          ]}
        />
      </Seccion>
      {g.anulados.length > 0 && (
        <Seccion titulo={`Anuladas (${g.anulados.length})`} ayuda="Las facturas anuladas no suman IVA. Se muestran para que quede el rastro.">
          <ul className="divide-y divide-borde text-sm">
            {g.anulados.map((f) => (
              <li key={f.id} className="flex justify-between gap-3 py-2">
                <span>
                  {f.numero} · {f.cliente}
                </span>
                <span className="tabular-nums line-through">{formatoPesos(f.iva)}</span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
    </div>
  )
}

function Recibido({ data, empresa }: { data: DatosIva; empresa: CodigoEmpresa }) {
  const permisos = usePermisosTributario()
  const reparto = useRepartoIva(empresa)
  const columnas: Columna<PagoIva>[] = [
    { clave: 'pago', titulo: 'Pago', render: (f) => <Doc numero={f.documento} cliente={f.cliente} fecha={f.fecha} /> },
    { clave: 'rec', titulo: 'Cubre de la factura', alinear: 'derecha', render: (f) => formatoPesos(f.cubierto), valorOrden: (f) => Number(f.cubierto) },
    { clave: 'iva', titulo: 'IVA de este pago', alinear: 'derecha', render: (f) => formatoPesos(f.iva), valorOrden: (f) => Number(f.iva), total: () => formatoPesos(data.recaudado.iva) },
    {
      clave: 'modo',
      titulo: 'Reparto',
      render: (f) =>
        permisos.reparto ? (
          <select
            aria-label={`Reparto del IVA del pago de ${f.documento}`}
            className="rounded-md border border-borde bg-superficie px-2 py-1 text-sm"
            value={f.modo}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) =>
              reparto.mutate(
                { id: f.aplicacion, modo: e.target.value as PagoIva['modo'] },
                {
                  onSuccess: () => notificar('Reparto del IVA actualizado.'),
                  onError: (er) => notificar(erroresDeApi(er).general ?? 'No se pudo cambiar.', { tono: 'peligro' }),
                },
              )
            }
          >
            {Object.entries(MODOS).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </select>
        ) : (
          MODOS[f.modo]
        ),
    },
  ]
  return (
    <Seccion titulo="IVA recibido con los pagos" ayuda={`${GLOSARIO.iva_recaudado} El último pago de una factura siempre completa el IVA exacto.`}>
      <Tabla titulo="IVA recibido" filas={data.recaudado.pagos} claveFila={(f) => f.aplicacion} columnas={columnas} vacio="No hay pagos de facturas con IVA en estas fechas." />
      {data.recaudado.sin_factura.length > 0 && (
        <p className="mt-3 text-sm text-tinta-suave">
          Hay {data.recaudado.sin_factura.length} cobros sin factura: no tienen IVA identificable.
        </p>
      )}
    </Seccion>
  )
}

function Compras({ data, empresa }: { data: DatosIva; empresa: CodigoEmpresa }) {
  const permisos = usePermisosTributario()
  const [elegida, setElegida] = useState<CompraIva | null>(null)
  const d = data.descontable
  return (
    <Seccion titulo="IVA de tus compras" ayuda={GLOSARIO.iva_descontable}>
      <p className="mb-3 text-sm text-tinta-suave">
        Validado {formatoPesos(d.procedente)} · Podría descontarse {formatoPesos(d.potencial)} · Falta soporte{' '}
        {formatoPesos(d.pendiente)} · No descontable {formatoPesos(d.no_descontable)}
      </p>
      <Tabla
        titulo="Compras con IVA"
        filas={d.facturas}
        claveFila={(f) => f.id}
        onFilaClick={permisos.revisarCompra ? setElegida : undefined}
        vacio="No hay compras con IVA registradas en estas fechas."
        columnas={[
          {
            clave: 'fac',
            titulo: 'Factura',
            render: (f) => (
              <span className="block">
                <span className="block font-medium">{f.numero}</span>
                <span className="block text-sm text-tinta-suave">
                  {f.proveedor} · {formatoFecha(f.fecha)}
                </span>
              </span>
            ),
          },
          { clave: 'con', titulo: 'Concepto', render: (f) => f.concepto || f.categoria },
          { clave: 'iva', titulo: 'IVA', alinear: 'derecha', render: (f) => formatoPesos(f.iva), valorOrden: (f) => Number(f.iva), total: () => formatoPesos(d.total_iva_compras) },
          { clave: 'est', titulo: 'Estado', render: (f) => <Insignia tono={ESTADO_COMPRA[f.estado].tono}>{ESTADO_COMPRA[f.estado].etiqueta}</Insignia> },
        ]}
      />
      <PanelRevisarCompra compra={elegida} empresa={empresa} onCerrar={() => setElegida(null)} />
    </Seccion>
  )
}

function PanelRevisarCompra({ compra, empresa, onCerrar }: { compra: CompraIva | null; empresa: CodigoEmpresa; onCerrar: () => void }) {
  return (
    <PanelLateral abierto={compra !== null} titulo={compra ? `Factura ${compra.numero}` : 'Factura'} subtitulo={compra?.proveedor} onCerrar={onCerrar}>
      {compra && <FormRevision key={compra.id} compra={compra} empresa={empresa} onListo={onCerrar} />}
    </PanelLateral>
  )
}

function FormRevision({ compra, empresa, onListo }: { compra: CompraIva; empresa: CodigoEmpresa; onListo: () => void }) {
  const revisar = useRevisarCompra(empresa)
  const [estado, setEstado] = useState<EstadoCompra>(compra.estado)
  const [motivo, setMotivo] = useState(compra.motivo)
  const [periodo, setPeriodo] = useState(compra.periodo_descuento !== compra.fecha ? compra.periodo_descuento : '')
  const errores = revisar.error ? erroresDeApi(revisar.error) : null
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        revisar.mutate(
          { id: compra.id, estado, motivo, periodo_descuento: periodo || null },
          {
            onSuccess: () => {
              notificar('Revisión guardada.')
              onListo()
            },
          },
        )
      }}
    >
      <p>
        IVA de esta compra: <strong>{formatoPesos(compra.iva)}</strong>
        {!compra.electronica && ' · sin factura electrónica registrada'}
      </p>
      <CampoSelect
        etiqueta="¿Se puede descontar?"
        value={estado}
        onChange={(e) => setEstado(e.target.value as EstadoCompra)}
        opciones={(Object.keys(ESTADO_COMPRA) as EstadoCompra[]).map((k) => ({ valor: k, etiqueta: ESTADO_COMPRA[k].etiqueta }))}
        nota={ESTADO_COMPRA[estado].ayuda}
      />
      <CampoTexto etiqueta="Motivo u observación" value={motivo} onChange={(e) => setMotivo(e.target.value)} error={errores?.campos.motivo} />
      <CampoFecha
        etiqueta="Descontar en otro periodo (opcional)"
        valor={periodo}
        onCambio={setPeriodo}
        ayuda="Solo si tu contador decide descontarlo en un periodo posterior al de la factura."
        error={errores?.campos.periodo_descuento}
      />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <Boton type="submit" cargando={revisar.isPending}>
        Guardar revisión
      </Boton>
    </form>
  )
}
