import { useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { CargandoFicha } from '../../components/CargandoFicha'
import { EnlaceVolver } from '../../components/EnlaceVolver'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useCotizacion } from './api'
import { textoNumero } from './datosEditor'
import { LogoEmpresa } from './LogoEmpresa'
import type { Cotizacion } from './types'

/** Suma días a una fecha 'AAAA-MM-DD' (para "válida hasta"). */
function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function porcentaje(fraccion: string) {
  return `${(Number(fraccion) * 100).toLocaleString('es-CO', { maximumFractionDigits: 3 })} %`
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  if (!valor) return null
  return (
    <p>
      <span className="text-tinta-suave">{etiqueta}: </span>
      {valor}
    </p>
  )
}

function Documento({ c }: { c: Cotizacion }) {
  const doc = c.documento
  const filasTotales: [string, string, boolean?][] = [['Subtotal', c.subtotal]]
  if (c.sumar_retenciones) {
    filasTotales.push([`Retención en la fuente ${porcentaje(c.pct_rte_fte)}`, c.valor_rte_fte])
    filasTotales.push([`Retención ICA ${porcentaje(c.pct_rte_ica)}`, c.valor_rte_ica])
    filasTotales.push(['Total antes de IVA', c.total_antes_iva])
  }
  if (Number(c.pct_iva) > 0) filasTotales.push([`IVA ${porcentaje(c.pct_iva)}`, c.valor_iva])
  filasTotales.push(['TOTAL', c.total, true])

  return (
    <article className="mx-auto max-w-4xl rounded-xl border border-borde bg-superficie p-8 text-[15px] shadow-elevada sm:p-12 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-marca pb-6">
        <div className="space-y-2">
          <LogoEmpresa codigo={c.empresa} nombre={c.empresa_nombre} />
          <div className="text-sm text-tinta-suave">
            <p className="font-medium text-tinta">{c.empresa_nombre}</p>
            {doc.empresa_documento && (
              <p>
                {doc.empresa_persona_natural ? 'C.C.' : 'NIT'} {doc.empresa_documento}
              </p>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="text-sm tracking-widest text-tinta-suave uppercase">Cotización</p>
          <p className="text-2xl font-semibold">N.º {c.numero}</p>
          <p className="mt-2 text-sm">Fecha: {formatoFecha(c.fecha)}</p>
          <p className="text-sm">Válida hasta: {formatoFecha(sumarDias(c.fecha, c.validez_dias))}</p>
        </div>
      </header>

      <section className="grid gap-6 border-b border-borde py-6 sm:grid-cols-2">
        <div className="space-y-0.5">
          <p className="text-xs tracking-wide text-tinta-suave uppercase">Cliente</p>
          <p className="font-medium">{doc.cliente_razon_social}</p>
          {doc.cliente_documento && <p className="text-sm">NIT / C.C. {doc.cliente_documento}</p>}
          {c.contacto_nombre && (
            <p className="text-sm">
              Atención: {c.contacto_nombre}
              {doc.contacto_cargo ? ` · ${doc.contacto_cargo}` : ''}
            </p>
          )}
          {(doc.contacto_email || doc.contacto_telefono) && (
            <p className="text-sm text-tinta-suave">
              {[doc.contacto_email, doc.contacto_telefono].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <div className="space-y-0.5 text-sm">
          <p className="text-xs tracking-wide text-tinta-suave uppercase">Trabajo</p>
          <Dato etiqueta="Marca / proyecto" valor={c.referencia} />
          <Dato etiqueta="Trabajo" valor={c.trabajo} />
          <Dato etiqueta="Concepto" valor={c.concepto_general} />
          <Dato etiqueta="Territorio" valor={c.territorio} />
          <Dato etiqueta="Tiempo" valor={c.tiempo} />
          <Dato etiqueta="Medios" valor={c.medios} />
        </div>
      </section>

      <table className="mt-6 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-marca text-left">
            <th className="py-2 pr-2">Concepto</th>
            <th className="py-2 pr-2">Descripción</th>
            <th className="py-2 pr-2 text-right">Cant.</th>
            <th className="py-2 pr-2 text-right">Duración</th>
            <th className="py-2 pr-2 text-right">Valor unitario</th>
            <th className="py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {c.items.map((i) => (
            <tr key={i.id} className="border-b border-borde align-top break-inside-avoid">
              <td className="py-2 pr-2">{i.categoria_nombre}</td>
              <td className="py-2 pr-2">
                {i.descripcion}
                {i.notas && <span className="block text-xs text-tinta-suave">{i.notas}</span>}
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{textoNumero(i.cantidad)}</td>
              <td className="py-2 pr-2 text-right tabular-nums">
                {Number(i.dias) > 0 ? `${textoNumero(i.dias)} ${Number(i.dias) === 1 ? 'día' : 'días'}` : '—'}
                {Number(i.dias_viaje) > 0 && (
                  <span className="block text-xs text-tinta-suave">+ {textoNumero(i.dias_viaje)} de viaje</span>
                )}
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{formatoPesos(i.valor_unitario)}</td>
              <td className="py-2 text-right font-medium tabular-nums">{formatoPesos(i.valor_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-4 flex justify-end break-inside-avoid">
        <dl className="w-full max-w-sm text-sm">
          {filasTotales.map(([etiqueta, valor, fuerte]) => (
            <div
              key={etiqueta}
              className={`flex justify-between gap-4 py-1.5 ${fuerte ? 'mt-1 border-t-2 border-marca pt-2 text-lg font-semibold' : ''}`}
            >
              <dt className={fuerte ? '' : 'text-tinta-suave'}>{etiqueta}</dt>
              <dd className="tabular-nums">{formatoPesos(valor)}</dd>
            </div>
          ))}
          <p className="pt-1 text-right text-xs text-tinta-suave">Valores en pesos colombianos (COP).</p>
        </dl>
      </div>

      <section className="mt-8 space-y-2 border-t border-borde pt-6 text-sm break-inside-avoid">
        <p className="text-xs tracking-wide text-tinta-suave uppercase">Condiciones</p>
        <p>
          Validez de la oferta: {c.validez_dias} días · Forma de pago: {c.plazo_pago_dias} días.
        </p>
        {c.condiciones && <p className="whitespace-pre-line">{c.condiciones}</p>}
      </section>
    </article>
  )
}

/** Documento de la cotización para el cliente: se imprime o se guarda en PDF desde el navegador. */
export function CotizacionDocumentoPage() {
  const { id } = useParams()
  const { data: cotizacion, isPending, isError, error: errorCarga, refetch } = useCotizacion(Number(id))

  if (isPending) return <CargandoFicha />
  if (isError || !cotizacion) return <ErrorCarga error={errorCarga} que="la cotización" onReintentar={refetch} />

  return (
    <>
      <div className="mx-auto mb-4 flex max-w-4xl flex-wrap items-center justify-between gap-3 print:hidden">
        <EnlaceVolver a={`/cotizaciones/${cotizacion.id}`} texto="Volver a la cotización" />
        <div className="flex items-center gap-3">
          <p className="hidden text-sm text-tinta-suave md:block">
            Para PDF: en la ventana de imprimir elige «Guardar como PDF».
          </p>
          <Boton icono="imprimir" onClick={() => window.print()}>
            Imprimir o guardar PDF
          </Boton>
        </div>
      </div>
      {cotizacion.estado === 'ANULADA' && (
        <div className="mx-auto mb-4 max-w-4xl">
          <Aviso tono="peligro">Esta cotización está anulada: no la envíes al cliente.</Aviso>
        </div>
      )}
      <Documento c={cotizacion} />
    </>
  )
}
