import { useRef } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { formatoPesos } from '../../lib/formato'
import { useLeerDian } from './api'
import { DetalleDian, MensajesDian } from './DetalleDian'
import { ACEPTA_DIAN, type LecturaDian } from './types'

interface Props {
  lectura: LecturaDian | null
  onLeida: (lectura: LecturaDian) => void
  onQuitar: () => void
}

/**
 * Cargar la factura electrónica de la DIAN (E5-3): el .zip que llegó con ella o el .xml suelto. El sistema lee el
 * XML y llena el formulario. No guarda el archivo; solo toma sus datos. Si algo no cuadra (IVA, cliente, factura
 * repetida) lo dice y no deja registrar.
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
    <div className="space-y-3 rounded-lg border border-borde bg-sutil p-3">
      <input
        ref={entrada}
        type="file"
        accept={ACEPTA_DIAN}
        className="sr-only"
        aria-label="Archivo .zip o .xml de la factura de la DIAN"
        onChange={(e) => void elegir(e.target.files?.[0])}
      />
      {!f ? (
        <>
          <p className="text-sm">
            ¿Ya hiciste la factura en la DIAN? Carga el <strong>.zip</strong> que llegó con ella (o el <strong>.xml</strong>)
            y el sistema llena los datos solo.
          </p>
          <Boton
            variante="secundario"
            icono="subir"
            cargando={leer.isPending}
            textoCargando="Leyendo el archivo…"
            onClick={() => entrada.current?.click()}
          >
            Cargar el .zip o .xml de la DIAN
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
            <Boton variante="secundario" tamano="sm" onClick={onQuitar}>
              Quitar
            </Boton>
          </div>
          <DetalleDian lectura={lectura} />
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
          <MensajesDian lectura={lectura} />
        </>
      )}
      {leer.isError && <Aviso tono="peligro">{erroresDeApi(leer.error).general}</Aviso>}
    </div>
  )
}
