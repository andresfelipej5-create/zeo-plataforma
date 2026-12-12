import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Insignia } from '../../components/Insignia'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { hoyLocal } from '../costos/fechas'
import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import { useGastosFijos, useMesGastosFijos, usePrepararMes } from './api'
import { PanelEgreso } from './PanelEgreso'
import { PanelGastoFijo } from './PanelGastoFijo'
import { NOMBRE_EMPRESA, estadoGastoFijo, nombreMes, type DatosEgreso, type FilaGastoFijo, type GastoFijo } from './types'

interface Props {
  empresa: FiltroEmpresa
  onListo: (mensaje: string) => void
}

type Panel =
  | { tipo: 'gasto'; gasto?: GastoFijo; planeado?: string | null }
  | { tipo: 'pago'; inicial: Partial<DatosEgreso>; concepto: string }

/**
 * Gastos fijos del mes (E10-2): lo planeado de cada gasto frente a lo que ya se pagó (los egresos que dicen qué gasto
 * fijo pagan). «Preparar el mes» copia el valor mensual de cada gasto al plan del mes.
 */
export function VistaGastosFijos({ empresa, onListo }: Props) {
  const puedeCrear = usePermiso('egresos.add_gastofijo')
  const puedeCorregir = usePermiso('egresos.change_gastofijo')
  const puedePagar = usePermiso('egresos.add_egreso')
  const hoy = hoyLocal()
  const [mes, setMes] = useState(() => hoy.slice(0, 7))
  const { data, isPending, isError, error: errorCarga, refetch } = useMesGastosFijos(mes, empresa)
  const { data: gastos } = useGastosFijos(empresa)
  const preparar = usePrepararMes()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [error, setError] = useState<string | null>(null)
  const nombre = mes ? nombreMes(mes) : ''
  const empresaInicial = empresa === 'AMBAS' ? '' : empresa
  const atrasados = (data?.filas ?? []).filter((f) => f.atrasado)

  function listo(m: string) {
    setPanel(null)
    onListo(m)
  }

  async function prepararMes() {
    setError(null)
    try {
      const r = await preparar.mutateAsync({ periodo: mes, empresa })
      onListo(
        r.creados === 0
          ? `El plan de ${nombre} ya estaba listo.`
          : `Listo: se agregaron ${r.creados === 1 ? '1 gasto fijo' : `${r.creados} gastos fijos`} al plan de ${nombre}.`,
      )
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  function pagar(f: FilaGastoFijo) {
    // La fecha debe caer en el mes que se mira, para que sume a lo pagado de ese mes.
    const fecha = hoy.startsWith(mes) ? hoy : (f.fecha_pago ?? `${mes}-01`)
    setPanel({
      tipo: 'pago',
      concepto: f.concepto,
      inicial: {
        empresa: f.empresa,
        categoria: f.categoria,
        gasto_fijo: f.gasto_fijo,
        concepto: `${f.concepto} de ${nombre}`,
        valor: aCentavos(f.falta) > 0n ? f.falta : '',
        fecha,
      },
    })
  }

  const columnas: Columna<FilaGastoFijo>[] = [
    {
      clave: 'concepto',
      titulo: 'Gasto fijo',
      render: (f) => (
        <span>
          <span className="font-medium">{f.concepto}</span>
          <span className="block text-sm text-tinta-suave">
            {f.categoria_nombre} · {NOMBRE_EMPRESA[f.empresa]}
            {f.fecha_pago ? ` · se paga el ${formatoFecha(f.fecha_pago)}` : ''}
          </span>
        </span>
      ),
      valorOrden: (f) => f.concepto,
    },
    {
      clave: 'estado',
      titulo: 'Estado',
      render: (f) => {
        const e = estadoGastoFijo(f)
        return <Insignia tono={e.tono}>{e.etiqueta}</Insignia>
      },
    },
    {
      clave: 'planeado',
      titulo: 'Planeado',
      alinear: 'derecha',
      render: (f) => (f.planeado === null ? '—' : formatoPesos(f.planeado)),
      valorOrden: (f) => Number(f.planeado ?? 0),
    },
    {
      clave: 'pagado',
      titulo: 'Pagado',
      alinear: 'derecha',
      render: (f) => formatoPesos(f.pagado),
      valorOrden: (f) => Number(f.pagado),
    },
    {
      clave: 'falta',
      titulo: 'Falta',
      alinear: 'derecha',
      render: (f) => (aCentavos(f.falta) > 0n ? <strong>{formatoPesos(f.falta)}</strong> : '—'),
      valorOrden: (f) => Number(f.falta),
    },
    {
      clave: 'accion',
      titulo: 'Acción',
      render: (f) =>
        puedePagar && f.estado !== 'PAGADO' && f.estado !== 'SIN_PLAN' ? (
          <Boton
            variante="secundario"
            // El botón está dentro de una fila que también se toca: el clic y el Enter no deben abrir la fila.
            onClick={(e) => {
              e.stopPropagation()
              pagar(f)
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            Registrar pago
          </Boton>
        ) : null,
    },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full sm:w-56">
          <CampoTexto etiqueta="Mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
        </div>
        {puedeCrear && (
          <Boton variante="secundario" onClick={() => setPanel({ tipo: 'gasto' })} disabled={!mes}>
            Agregar un gasto fijo
          </Boton>
        )}
      </div>
      {error && <Aviso tono="peligro">{error}</Aviso>}
      {isError ? (
        <ErrorCarga error={errorCarga} que="los gastos fijos" onReintentar={refetch} />
      ) : !mes ? (
        <Aviso tono="neutro">Elija un mes para ver sus gastos fijos.</Aviso>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
            <Tarjeta titulo={`Planeado para ${nombre}`} valor={data ? formatoPesos(data.planeado) : '…'} />
            <Tarjeta titulo="Ya se pagó" valor={data ? formatoPesos(data.pagado) : '…'} tono="exito" />
            <Tarjeta
              titulo="Falta por pagar"
              valor={data ? formatoPesos(data.falta) : '…'}
              tono={atrasados.length > 0 ? 'peligro' : 'acento'}
              detalle={
                atrasados.length > 0
                  ? `${atrasados.length} ${atrasados.length === 1 ? 'gasto atrasado' : 'gastos atrasados'}`
                  : undefined
              }
            />
          </div>
          {data && data.sin_planear.length > 0 && (
            <Aviso tono="acento">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {data.sin_planear.length === 1
                    ? `«${data.sin_planear[0].concepto}» todavía no está`
                    : `${data.sin_planear.length} gastos fijos todavía no están`}{' '}
                  en el plan de {nombre}. Al preparar el mes se agrega cada uno con su valor de cada mes.
                </span>
                {puedeCrear && (
                  <Boton onClick={() => void prepararMes()} cargando={preparar.isPending}>
                    Preparar el mes
                  </Boton>
                )}
              </span>
            </Aviso>
          )}
          {data && data.sin_asociar.cantidad > 0 && (
            <Aviso tono="neutro">
              {data.sin_asociar.cantidad === 1 ? 'Hay 1 egreso' : `Hay ${data.sin_asociar.cantidad} egresos`} de este mes
              ({formatoPesos(data.sin_asociar.total)}) en categorías de gasto fijo que no dicen qué gasto pagan. Ábralos en
              la pestaña «Egresos» y elija el gasto fijo para que cuenten aquí.
            </Aviso>
          )}
          <Tabla
            titulo={`Gastos fijos de ${nombre}`}
            columnas={columnas}
            filas={data?.filas ?? []}
            claveFila={(f) => f.gasto_fijo}
            cargando={isPending}
            onFilaClick={
              puedeCorregir
                ? (f) => {
                    const gasto = gastos?.find((g) => g.id === f.gasto_fijo)
                    if (gasto) setPanel({ tipo: 'gasto', gasto, planeado: f.planeado })
                  }
                : undefined
            }
            vacio={
              (gastos ?? []).length === 0
                ? 'Todavía no hay gastos fijos. Agregue el arriendo, los servicios y lo demás que se paga cada mes.'
                : `No hay gastos fijos planeados para ${nombre}.`
            }
          />
        </>
      )}
      {panel?.tipo === 'gasto' && (
        <PanelGastoFijo
          gasto={panel.gasto}
          mes={mes}
          planeadoMes={panel.planeado ?? null}
          empresaInicial={empresaInicial}
          onCerrar={() => setPanel(null)}
          onListo={listo}
        />
      )}
      {panel?.tipo === 'pago' && (
        <PanelEgreso
          empresaInicial={empresaInicial}
          inicial={panel.inicial}
          conceptoGastoFijo={panel.concepto}
          onCerrar={() => setPanel(null)}
          onListo={listo}
        />
      )}
    </div>
  )
}
