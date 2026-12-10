import { useState } from 'react'
import { Link } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { CampoTexto } from '../../components/CampoTexto'
import { Insignia } from '../../components/Insignia'
import { Tabla, type Columna } from '../../components/Tabla'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useEmpresa } from '../empresa/EmpresaContext'
import { SelectorProveedor } from '../proveedores/SelectorProveedor'
import { useCostos, useResumenCostos, type FiltrosCostos } from './api'
import { hoyLocal, rangoMes } from './fechas'
import { ESTADOS_PAGO, nombreCosto, nombreTrabajo, type Costo } from './types'

/** Consolidado de un proveedor en un periodo (RF-44): todo lo de mayo y junio, pagado o no. */
export function ConsolidadoProveedor() {
  const { empresa } = useEmpresa()
  const [proveedor, setProveedor] = useState<{ id: number; nombre: string } | null>(null)
  const [mesInicial] = useState(() => hoyLocal().slice(0, 7))
  const [desdeMes, setDesdeMes] = useState(mesInicial)
  const [hastaMes, setHastaMes] = useState(mesInicial)
  const desde = desdeMes ? rangoMes(desdeMes)[0] : ''
  const hasta = hastaMes ? rangoMes(hastaMes)[1] : ''
  const listo = proveedor !== null && desde && hasta && desde <= hasta
  const filtros: FiltrosCostos = { empresa, proveedor: proveedor?.id ?? '', activo: 'true', desde, hasta }
  const { data, isPending } = useCostos({ ...filtros, page_size: 500 }, Boolean(listo))
  const { data: resumen } = useResumenCostos(filtros, Boolean(listo))

  const columnas: Columna<Costo>[] = [
    { clave: 'fecha', titulo: 'Fecha', render: (c) => formatoFecha(c.fecha) },
    {
      clave: 'trabajo',
      titulo: 'Trabajo',
      render: (c) => (
        <span>
          <Link to={`/proyectos/${c.proyecto}`} className="text-acento hover:underline">
            {nombreTrabajo(c) || `Proyecto ${c.proyecto}`}
          </Link>
          <span className="block text-sm text-tinta-suave">
            {nombreCosto(c)}
            {c.numero_documento ? ` · N.º ${c.numero_documento}` : ''}
          </span>
        </span>
      ),
    },
    { clave: 'valor', titulo: 'Valor', alinear: 'derecha', render: (c) => formatoPesos(c.valor) },
    { clave: 'pagado', titulo: 'Pagado', alinear: 'derecha', render: (c) => formatoPesos(c.pagado) },
    { clave: 'saldo', titulo: 'Debe', alinear: 'derecha', render: (c) => formatoPesos(c.saldo) },
    {
      clave: 'estado',
      titulo: 'Estado',
      render: (c) => <Insignia tono={ESTADOS_PAGO[c.estado_pago].tono}>{ESTADOS_PAGO[c.estado_pago].etiqueta}</Insignia>,
    },
  ]

  return (
    <div className="space-y-4">
      <p className="text-tinta-suave">
        Todo lo de un proveedor en un periodo (por ejemplo, «todo lo de mayo y junio»), pagado o no.
      </p>
      <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
        <SelectorProveedor
          valor={proveedor?.id ?? null}
          etiquetaValor={proveedor?.nombre}
          onCambio={(p) => setProveedor(p ? { id: p.id, nombre: p.nombre } : null)}
        />
        <CampoTexto etiqueta="Desde el mes" type="month" value={desdeMes} onChange={(e) => setDesdeMes(e.target.value)} />
        <CampoTexto etiqueta="Hasta el mes" type="month" value={hastaMes} onChange={(e) => setHastaMes(e.target.value)} />
      </div>
      {!proveedor ? (
        <Aviso tono="neutro">Elija un proveedor para ver su consolidado.</Aviso>
      ) : !listo ? (
        <Aviso tono="alerta">El mes final no puede ser antes del inicial.</Aviso>
      ) : (
        <>
          {resumen && (
            <p className="text-lg" aria-live="polite">
              {resumen.cantidad === 0
                ? `No hay costos de ${proveedor.nombre} en ese periodo.`
                : `${proveedor.nombre}: ${resumen.cantidad === 1 ? '1 costo' : `${resumen.cantidad} costos`} por ${formatoPesos(resumen.valor)}. ` +
                  (aCentavos(resumen.saldo) === 0n
                    ? 'Todo está pagado.'
                    : `Pagado ${formatoPesos(resumen.pagado)}; se le deben ${formatoPesos(resumen.saldo)}.`)}
            </p>
          )}
          <Tabla
            titulo={`Consolidado de ${proveedor.nombre}`}
            columnas={columnas}
            filas={data?.results ?? []}
            claveFila={(c) => c.id}
            cargando={isPending}
            vacio="No hay costos en ese periodo."
          />
        </>
      )}
    </div>
  )
}
