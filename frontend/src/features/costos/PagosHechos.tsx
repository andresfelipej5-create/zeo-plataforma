import { useState } from 'react'
import { Insignia } from '../../components/Insignia'
import { Paginador } from '../../components/Paginador'
import { Tabla, type Columna } from '../../components/Tabla'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useEmpresa } from '../empresa/EmpresaContext'
import { SelectorProveedor } from '../proveedores/SelectorProveedor'
import { usePagos } from './api'
import { PanelDetallePago } from './PanelDetallePago'
import type { Pago } from './types'

/** Pagos hechos a proveedores (historial, E4-2). Tocar uno muestra qué costos cubrió. */
export function PagosHechos({ onListo }: { onListo: (m: string) => void }) {
  const { empresa } = useEmpresa()
  const [pagina, setPagina] = useState(1)
  const [proveedor, setProveedor] = useState<{ id: number; nombre: string } | null>(null)
  const { data, isPending } = usePagos({ empresa, proveedor: proveedor?.id ?? '', page: pagina })
  const [viendo, setViendo] = useState<Pago | null>(null)

  const columnas: Columna<Pago>[] = [
    { clave: 'fecha', titulo: 'Fecha', render: (p) => formatoFecha(p.fecha) },
    {
      clave: 'proveedor',
      titulo: 'Proveedor',
      render: (p) => (
        <span>
          <strong>{p.proveedor_nombre}</strong>
          <span className="block text-sm text-tinta-suave">
            {p.aplicaciones.length === 1 ? '1 costo' : `${p.aplicaciones.length} costos`}
            {p.referencia ? ` · ${p.referencia}` : ''}
          </span>
        </span>
      ),
    },
    { clave: 'cuenta', titulo: 'Cuenta', render: (p) => p.cuenta_nombre || '—' },
    {
      clave: 'valor',
      titulo: 'Salió',
      alinear: 'derecha',
      render: (p) => (p.activo ? formatoPesos(p.valor) : <s className="text-tinta-suave">{formatoPesos(p.valor)}</s>),
    },
    {
      clave: 'estado',
      titulo: '',
      render: (p) => (p.activo ? null : <Insignia tono="neutro">Anulado</Insignia>),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="max-w-md">
        <SelectorProveedor
          valor={proveedor?.id ?? null}
          etiquetaValor={proveedor?.nombre}
          onCambio={(p) => {
            setPagina(1)
            setProveedor(p ? { id: p.id, nombre: p.nombre } : null)
          }}
        />
      </div>
      <Tabla
        titulo="Pagos hechos a proveedores"
        columnas={columnas}
        filas={data?.results ?? []}
        claveFila={(p) => p.id}
        cargando={isPending}
        onFilaClick={setViendo}
        vacio={proveedor ? `No hay pagos a ${proveedor.nombre}.` : 'Aún no hay pagos registrados.'}
      />
      <Paginador pagina={pagina} total={data?.count ?? 0} onCambio={setPagina} />
      {viendo && (
        <PanelDetallePago
          pago={viendo}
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
