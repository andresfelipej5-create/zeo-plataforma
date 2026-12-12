import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { Dialogo } from '../../components/Dialogo'
import { Insignia } from '../../components/Insignia'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import { useAnularFacturaEgreso, useFacturasPorPagar } from './api'
import { PanelEgreso } from './PanelEgreso'
import { estadoFactura, NOMBRE_EMPRESA, type FacturaEgreso } from './types'

/**
 * Facturas de proveedores por pagar que no son de un trabajo (T-56): las que vencen primero arriba. Tocar una abre
 * «Registrar el pago» con lo que falta pagar ya escrito; si se le retuvo algo al proveedor, se escribe la retención.
 */
export function VistaFacturasPorPagar({
  empresa,
  onListo,
}: {
  empresa: FiltroEmpresa
  onListo: (mensaje: string) => void
}) {
  const { data, isPending, isError, error: errorCarga, refetch } = useFacturasPorPagar(empresa)
  const puedePagar = usePermiso('egresos.add_egreso')
  const puedeAnular = usePermiso('egresos.delete_facturaegreso')
  const anular = useAnularFacturaEgreso()
  const [pagando, setPagando] = useState<FacturaEgreso | null>(null)
  const [anulando, setAnulando] = useState<FacturaEgreso | null>(null)
  const [error, setError] = useState<string | null>(null)
  const facturas = data?.results ?? []
  const total = sumarDecimales(facturas.map((f) => f.saldo))
  const vencidas = facturas.filter((f) => f.estado === 'VENCIDO')

  const columnas: Columna<FacturaEgreso>[] = [
    {
      clave: 'vence',
      titulo: 'Vence',
      render: (f) => {
        const e = estadoFactura(f.estado)
        return (
          <span>
            {formatoFecha(f.fecha_vencimiento)}
            <span className="block">
              <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
            </span>
          </span>
        )
      },
      valorOrden: (f) => f.fecha_vencimiento,
    },
    {
      clave: 'proveedor',
      titulo: 'Proveedor',
      render: (f) => (
        <span>
          <span className="font-medium">{f.proveedor_nombre}</span>
          <span className="block text-sm text-tinta-suave">
            Factura {f.numero} · {f.concepto}
          </span>
        </span>
      ),
      valorOrden: (f) => f.proveedor_nombre,
    },
    {
      clave: 'categoria',
      titulo: 'Categoría',
      render: (f) => (
        <span>
          {f.categoria_nombre}
          <span className="block text-sm text-tinta-suave">{NOMBRE_EMPRESA[f.empresa]}</span>
        </span>
      ),
      valorOrden: (f) => f.categoria_nombre,
    },
    {
      clave: 'total',
      titulo: 'Total',
      alinear: 'derecha',
      render: (f) => (
        <span>
          {formatoPesos(f.total)}
          <span className="block text-sm text-tinta-suave">IVA {formatoPesos(f.iva)}</span>
        </span>
      ),
      valorOrden: (f) => Number(f.total),
    },
    {
      clave: 'saldo',
      titulo: 'Falta pagar',
      alinear: 'derecha',
      render: (f) => <strong>{formatoPesos(f.saldo)}</strong>,
      valorOrden: (f) => Number(f.saldo),
    },
  ]
  if (puedeAnular) {
    columnas.push({
      clave: 'acciones',
      titulo: 'Acciones',
      alinear: 'derecha',
      render: (f) => (
        <Boton
          variante="enlace"
          className="text-peligro"
          onClick={(e) => {
            e.stopPropagation()
            setAnulando(f)
          }}
        >
          Anular
        </Boton>
      ),
    })
  }

  async function confirmarAnular() {
    if (!anulando) return
    setError(null)
    try {
      await anular.mutateAsync(anulando.id)
      onListo(`Se anuló la factura ${anulando.numero} de ${anulando.proveedor_nombre}.`)
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
    setAnulando(null)
  }

  if (isError) return <ErrorCarga error={errorCarga} que="las facturas por pagar" onReintentar={refetch} />
  return (
    <div className="space-y-5">
      {error && <Aviso tono="peligro">{error}</Aviso>}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Tarjeta
          titulo="Falta pagar"
          valor={data ? formatoPesos(total) : '…'}
          detalle={data ? `${facturas.length} ${facturas.length === 1 ? 'factura' : 'facturas'}` : undefined}
          tono="acento"
        />
        <Tarjeta
          titulo="Vencidas"
          valor={data ? formatoPesos(sumarDecimales(vencidas.map((f) => f.saldo))) : '…'}
          detalle={data ? `${vencidas.length} ${vencidas.length === 1 ? 'factura' : 'facturas'}` : undefined}
        />
      </div>
      <Tabla
        titulo="Facturas por pagar"
        columnas={columnas}
        filas={facturas}
        claveFila={(f) => f.id}
        cargando={isPending}
        onFilaClick={puedePagar ? setPagando : undefined}
        vacio="No hay facturas de proveedores por pagar. Se agregan con «Registrar egresos» › cargar la factura."
      />
      {puedePagar && facturas.length > 0 && (
        <p className="text-sm text-tinta-suave">Toque una factura para registrar su pago.</p>
      )}
      {pagando && (
        <PanelEgreso
          empresaInicial={pagando.empresa}
          factura={pagando}
          onCerrar={() => setPagando(null)}
          onListo={(m) => {
            setPagando(null)
            onListo(m)
          }}
        />
      )}
      <Dialogo
        abierto={anulando !== null}
        titulo="¿Anular esta factura?"
        textoConfirmar="Sí, anularla"
        peligro
        cargando={anular.isPending}
        onCancelar={() => setAnulando(null)}
        onConfirmar={() => void confirmarAnular()}
      >
        Úselo solo si se registró por error. No se borra: queda en el historial como anulada. Si ya tiene pagos, primero
        anule los pagos.
      </Dialogo>
    </div>
  )
}
