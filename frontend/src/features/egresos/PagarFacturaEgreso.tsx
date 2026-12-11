import { CargandoBloque } from '../../components/Esqueleto'
import { PanelLateral } from '../../components/PanelLateral'
import { useFacturaEgreso } from './api'
import { PanelEgreso } from './PanelEgreso'

/** Pagar una factura de proveedor de Egresos desde otra pantalla (Cartera › Por pagar): la busca y abre el pago. */
export function PagarFacturaEgreso({
  id,
  onCerrar,
  onListo,
}: {
  id: number
  onCerrar: () => void
  onListo: (mensaje: string) => void
}) {
  const { data, isError } = useFacturaEgreso(id)
  if (data) return <PanelEgreso empresaInicial={data.empresa} factura={data} onCerrar={onCerrar} onListo={onListo} />
  return (
    <PanelLateral abierto titulo="Registrar el pago" onCerrar={onCerrar}>
      {isError ? <p className="text-peligro">No se pudo cargar la factura. Intente de nuevo.</p> : <CargandoBloque filas={4} />}
    </PanelLateral>
  )
}