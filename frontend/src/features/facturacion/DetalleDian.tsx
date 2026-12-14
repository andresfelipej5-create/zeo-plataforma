import { Aviso } from '../../components/Aviso'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { LecturaDian } from './types'

/** Los datos que trae el XML de la DIAN, como los va a registrar la plataforma (E5-3, T-55). */
export function DetalleDian({ lectura, compacto = false }: { lectura: LecturaDian; compacto?: boolean }) {
  const f = lectura.factura
  const { plataforma } = lectura
  const ivaRegistrar = plataforma.iva_a_registrar
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
      <dt className="text-tinta-suave">Cliente</dt>
      <dd>
        {f.cliente.nombre} · NIT {f.cliente.nit}
        {f.cliente.dv ? `-${f.cliente.dv}` : ''}
      </dd>
      <dt className="text-tinta-suave">Emitida</dt>
      <dd>
        {formatoFecha(f.fecha_emision)}
        {f.fecha_vencimiento ? ` · vence el ${formatoFecha(f.fecha_vencimiento)}` : ''}
        {f.dias_pago !== null ? ` (${f.dias_pago === 0 ? 'de contado' : `${f.dias_pago} días`})` : ''}
      </dd>
      <dt className="text-tinta-suave">Antes de IVA</dt>
      <dd>{formatoPesos(f.subtotal)}</dd>
      <dt className="text-tinta-suave">IVA</dt>
      <dd>
        {formatoPesos(f.iva)}
        {f.porcentaje_iva ? ` (${Number(f.porcentaje_iva)} %)` : ''}
        {ivaRegistrar && plataforma.iva_calculado && ivaRegistrar !== plataforma.iva_calculado && (
          <span className="block text-xs text-tinta-suave">
            La plataforma calcula {formatoPesos(plataforma.iva_calculado)}; se registra el de la factura.
          </span>
        )}
      </dd>
      {f.total && (
        <>
          <dt className="font-semibold">Total</dt>
          <dd className="font-semibold">{formatoPesos(f.total)}</dd>
        </>
      )}
      {!compacto &&
        f.retenciones.map((r) => (
          <RetencionInformada key={r.codigo} nombre={r.nombre} valor={r.valor} />
        ))}
      {!compacto && (
        <>
          <dt className="text-tinta-suave">CUFE</dt>
          <dd className="truncate" title={f.cufe}>
            {f.cufe || 'No trae'}
          </dd>
        </>
      )}
      {f.notas.length > 0 && (
        <>
          <dt className="text-tinta-suave">Notas</dt>
          <dd className="truncate" title={f.notas.join(' · ')}>
            {f.notas.join(' · ')}
          </dd>
        </>
      )}
    </dl>
  )
}

function RetencionInformada({ nombre, valor }: { nombre: string; valor: string | null }) {
  return (
    <>
      <dt className="text-tinta-suave">{nombre}</dt>
      <dd>{valor ? formatoPesos(valor) : '—'} (informada en la factura)</dd>
    </>
  )
}

/** Validación de la DIAN, lo que impide registrar (rojo), lo que conviene revisar (ámbar) y las observaciones. */
export function MensajesDian({ lectura }: { lectura: LecturaDian }) {
  const { validacion } = lectura.factura
  return (
    <div className="space-y-2">
      {validacion.validada && lectura.bloqueos.length === 0 && (
        <Aviso tono="exito">La DIAN validó esta factura.</Aviso>
      )}
      {lectura.bloqueos.map((b) => (
        <Aviso key={b} tono="peligro">
          {b}
        </Aviso>
      ))}
      {lectura.avisos.map((a) => (
        <Aviso key={a} tono="alerta">
          {a}
        </Aviso>
      ))}
      {validacion.notificaciones.length > 0 && (
        <details className="text-sm text-tinta-suave">
          <summary className="cursor-pointer">
            Observaciones de la DIAN ({validacion.notificaciones.length}) · no impiden registrar
          </summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {validacion.notificaciones.map((n, i) => (
              <li key={i}>
                {n.codigo}: {n.mensaje}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
