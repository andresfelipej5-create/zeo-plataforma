import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { CampoSelect } from '../../components/CampoSelect'
import { Dialogo } from '../../components/Dialogo'
import { formatoPesos } from '../../lib/formato'
import { useAnularDocumento, useCuentasPorCobrar } from './api'

interface Props {
  abierto: boolean
  documento: { id: number; numero: string; cliente: number }
  onCancelar: () => void
  onListo: (mensaje: string) => void
  onError: (mensaje: string) => void
}

/**
 * Confirmar la anulación de una factura o cuenta de cobro. Ofrece elegir la factura que la reemplaza entre las
 * vigentes del mismo cliente (B-7). Lo usan Cartera y el detalle de Facturación.
 */
export function DialogoAnular({ abierto, documento: d, onCancelar, onListo, onError }: Props) {
  const anular = useAnularDocumento()
  const [reemplazo, setReemplazo] = useState('')
  const { data: delCliente } = useCuentasPorCobrar({ cliente: d.cliente, page_size: 200 }, abierto)
  const candidatos = (delCliente?.results ?? []).filter((x) => x.id !== d.id && x.estado === 'EMITIDO')

  async function confirmar() {
    try {
      const otra = candidatos.find((x) => String(x.id) === reemplazo)
      await anular.mutateAsync({ id: d.id, reemplazado_por: otra?.id ?? null })
      onListo(`Se anuló ${d.numero}${otra ? ` (la reemplaza ${otra.numero})` : ''}. Ya no cuenta en lo que le deben.`)
    } catch (e) {
      onError(erroresDeApi(e).general ?? 'No se pudo anular. Intente de nuevo.')
    }
  }

  return (
    <Dialogo
      abierto={abierto}
      titulo={`¿Anular ${d.numero}?`}
      textoConfirmar="Sí, anularla"
      peligro
      cargando={anular.isPending}
      onCancelar={onCancelar}
      onConfirmar={() => void confirmar()}
    >
      <p>
        Úselo solo si se registró por error o se anuló en la DIAN. No se borra: queda como anulada y deja de contar en lo
        que le deben.
      </p>
      {candidatos.length > 0 && (
        <div className="mt-4">
          <CampoSelect
            etiqueta="¿Otra factura la reemplaza?"
            opcionVacia="Ninguna"
            opciones={candidatos.map((x) => ({ valor: String(x.id), etiqueta: `${x.numero} · ${formatoPesos(x.total)}` }))}
            value={reemplazo}
            onChange={(e) => setReemplazo(e.target.value)}
            ayuda="Si se emitió otra factura en lugar de esta, elíjala: queda anotado en el historial."
          />
        </div>
      )}
    </Dialogo>
  )
}
