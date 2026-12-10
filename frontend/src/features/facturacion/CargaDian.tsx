import { useRef } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useLeerDian } from './api'
import type { LecturaDian } from './types'

interface Props {
  lectura: LecturaDian | null
  onLeida: (lectura: LecturaDian) => void
  onQuitar: () => void
}

/**
 * Cargar el .zip de la factura electrónica de la DIAN (E5-3): el sistema lee el XML y llena el formulario. No guarda
 * el archivo; solo toma sus datos. Si algo no cuadra (IVA, cliente, factura repetida) lo dice y no deja registrar.
 */
export function CargaDian({ lectura, onLeida, onQuitar }: Props) {
  const entrada = useRef<HTMLInputElement>(null)
  const leer = useLeerDian()

  async function elegir(archivo: File | undefined) {
    if (!archivo) return
    leer.reset()
    try {
      onLeida(await leer.mutateAsync(archivo))
    } catch {
      // El error se muestra abajo (leer.error).
    } finally {
      if (entrada.current) entrada.current.value = ''
    }
  }

  const f = lectura?.factura
  return (
    <div className="space-y-3 rounded-lg border border-borde bg-fondo p-3">
      <input
        ref={entrada}
        type="file"
        accept=".zip,application/zip,application/x-zip-compressed"
        className="sr-only"
        aria-label="Archivo .zip de la factura de la DIAN"
        onChange={(e) => void elegir(e.target.files?.[0])}
      />
      {!f ? (
        <>
          <p className="text-sm">
            ¿Ya hizo la factura en la DIAN? Cargue el <strong>.zip</strong> que llegó con ella (trae el PDF y el XML) y el
            sistema llena los datos solo.
          </p>
          <Boton
            variante="secundario"
            cargando={leer.isPending}
            textoCargando="Leyendo el archivo…"
            onClick={() => entrada.current?.click()}
          >
            Cargar el .zip de la DIAN
          </Boton>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium">
              Factura {f.numero} de la DIAN
              <span className="block text-sm font-normal text-tinta-suave">
                {f.archivo_xml}
                {f.archivo_pdf ? ` · ${f.archivo_pdf}` : ''}
              </span>
            </p>
            <Boton variante="secundario" onClick={onQuitar}>
              Quitar
            </Boton>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm tabular-nums">
            <dt className="text-tinta-suave">Cliente</dt>
            <dd>
              {f.cliente.nombre} · NIT {f.cliente.nit}
            </dd>
            <dt className="text-tinta-suave">Emitida</dt>
            <dd>
              {formatoFecha(f.fecha_emision)}
              {f.fecha_vencimiento ? ` · vence el ${formatoFecha(f.fecha_vencimiento)}` : ''}
            </dd>
            <dt className="text-tinta-suave">Antes de IVA</dt>
            <dd>{formatoPesos(f.subtotal)}</dd>
            <dt className="text-tinta-suave">IVA</dt>
            <dd>
              {formatoPesos(f.iva)}
              {f.porcentaje_iva ? ` (${Number(f.porcentaje_iva)} %)` : ''}
            </dd>
            {f.total && (
              <>
                <dt className="font-semibold">Total</dt>
                <dd className="font-semibold">{formatoPesos(f.total)}</dd>
              </>
            )}
            {f.retenciones.map((r) => (
              <RetencionInformada key={r.codigo} nombre={r.nombre} valor={r.valor} />
            ))}
            <dt className="text-tinta-suave">CUFE</dt>
            <dd className="truncate" title={f.cufe}>
              {f.cufe || 'No trae'}
            </dd>
          </dl>
          {f.lineas.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer">Detalle ({f.lineas.length})</summary>
              <ul className="mt-1 space-y-1">
                {f.lineas.map((l, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{l.descripcion || 'Sin descripción'}</span>
                    {l.valor && <span className="tabular-nums">{formatoPesos(l.valor)}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {f.validacion.validada && <Aviso tono="exito">La DIAN validó esta factura.</Aviso>}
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
        </>
      )}
      {leer.isError && <Aviso tono="peligro">{erroresDeApi(leer.error).general}</Aviso>}
    </div>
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
