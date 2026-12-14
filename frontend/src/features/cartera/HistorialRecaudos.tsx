import { useState } from 'react'
import { Insignia } from '../../components/Insignia'
import { Paginador } from '../../components/Paginador'
import { Tabla, type Columna } from '../../components/Tabla'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { SelectorCliente } from '../cotizaciones/SelectorCliente'
import { useEmpresa } from '../empresa/EmpresaContext'
import type { Recaudo } from '../facturacion/types'
import { useRecaudos } from './api'
import { PanelDetalleRecaudo } from './PanelDetalleRecaudo'

/** Pagos recibidos de clientes (historial, E6-1). Tocar uno muestra qué facturas cubrió. */
export function HistorialRecaudos({ onListo }: { onListo: (m: string) => void }) {
  const { empresa } = useEmpresa()
  const [pagina, setPagina] = useState(1)
  const [cliente, setCliente] = useState<{ id: number; nombre: string } | null>(null)
  const { data, isPending } = useRecaudos({ empresa, cliente: cliente?.id ?? '', page: pagina })
  const [viendo, setViendo] = useState<Recaudo | null>(null)

  const columnas: Columna<Recaudo>[] = [
    { clave: 'fecha', titulo: 'Fecha', render: (r) => formatoFecha(r.fecha) },
    {
      clave: 'cliente',
      titulo: 'Cliente',
      render: (r) => (
        <span>
          <strong>{r.cliente_nombre}</strong>
          <span className="block text-sm text-tinta-suave">
            {r.aplicaciones.map((a) => a.documento_numero || ` (sin factura)`).join(', ')}
            {r.referencia ? ` · ${r.referencia}` : ''}
          </span>
        </span>
      ),
    },
    { clave: 'cuenta', titulo: 'Cómo pagó', render: (r) => r.cuenta_nombre || r.medio_nombre },
    {
      clave: 'valor',
      titulo: 'Entró',
      alinear: 'derecha',
      render: (r) =>
        r.activo ? formatoPesos(r.valor_recibido) : <s className="text-tinta-suave">{formatoPesos(r.valor_recibido)}</s>,
    },
    { clave: 'estado', titulo: '', render: (r) => (r.activo ? null : <Insignia tono="neutro">Anulado</Insignia>) },
  ]

  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <SelectorCliente
          valor={cliente?.id ?? null}
          etiquetaValor={cliente?.nombre}
          onCambio={(id, nombre) => {
            setPagina(1)
            setCliente(id === null ? null : { id, nombre })
          }}
        />
      </div>
      <Tabla
        titulo="Pagos recibidos de clientes"
        columnas={columnas}
        filas={data?.results ?? []}
        claveFila={(r) => r.id}
        cargando={isPending}
        onFilaClick={setViendo}
        vacio={cliente ? `No hay pagos de ${cliente.nombre}.` : 'Aún no hay pagos de clientes registrados.'}
      />
      <Paginador pagina={pagina} total={data?.count ?? 0} onCambio={setPagina} />
      {viendo && (
        <PanelDetalleRecaudo
          recaudo={viendo}
          onCerrar={() => setViendo(null)}
          onListo={(m) => {
            setViendo(null)
            onListo(m)
          }}
        />
      )}
    </div>
  )
}
