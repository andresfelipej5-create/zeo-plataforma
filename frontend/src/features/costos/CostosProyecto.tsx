import { useState } from 'react'
import { Boton } from '../../components/Boton'
import { EnlaceIr } from '../../components/EnlaceIr'
import { notificar } from '../../components/notificar'
import { Insignia } from '../../components/Insignia'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import type { Proyecto } from '../proyectos/types'
import { useCostos, useCostosSugeridos, useResumenCostos } from './api'
import { PanelCosto } from './PanelCosto'
import { PanelSugeridos } from './PanelSugeridos'
import { ESTADOS_PAGO, type Costo } from './types'

type Panel = { tipo: 'nuevo' } | { tipo: 'editar'; costo: Costo } | { tipo: 'sugeridos' } | null

/** Costos del trabajo en la ficha del proyecto: lo que se le debe a cada proveedor y cuánto ya se pagó (E4-1). */
export function CostosProyecto({ proyecto }: { proyecto: Proyecto }) {
  const puedeVer = usePermiso('costos.view_costoproyecto')
  const puedeAgregar = usePermiso('costos.add_costoproyecto')
  const puedeEditar = usePermiso('costos.change_costoproyecto')
  const filtros = { proyecto: proyecto.id, activo: 'true' as const }
  const { data, isPending } = useCostos({ ...filtros, page_size: 500 }, puedeVer)
  const { data: resumen } = useResumenCostos(filtros, puedeVer)
  const { data: sugeridos } = useCostosSugeridos(proyecto.id, puedeVer && puedeAgregar && proyecto.cotizacion !== null)
  const [panel, setPanel] = useState<Panel>(null)

  if (!puedeVer) return null
  const costos = data?.results ?? []
  const pendientesDeTraer = (sugeridos ?? []).filter((s) => !s.ya_registrado).length
  const nombre = [proyecto.cliente_nombre, proyecto.referencia].filter(Boolean).join(' · ')
  const datosProyecto = {
    id: proyecto.id,
    nombre,
    fecha: proyecto.fecha_inicio ?? proyecto.creado_en.slice(0, 10),
    empresa: proyecto.empresa,
  }

  const listo = (mensaje: string) => {
    setPanel(null)
    notificar(mensaje)
  }

  return (
    <section className="space-y-4 rounded-xl border border-borde bg-superficie p-5" aria-label="Costos del trabajo">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Costos del trabajo</h2>
        <EnlaceIr a="/costos">Ver lo que se debe</EnlaceIr>
      </div>

      {resumen && resumen.cantidad > 0 ? (
        <p>
          Este trabajo tiene <strong>{formatoPesos(resumen.valor)}</strong> en costos con proveedores.{' '}
          {aCentavos(resumen.saldo) === 0n ? (
            <>Ya está todo pagado.</>
          ) : (
            <>
              Ya se pagaron {formatoPesos(resumen.pagado)}; faltan <strong>{formatoPesos(resumen.saldo)}</strong>.
            </>
          )}
        </p>
      ) : (
        !isPending && <p className="text-tinta-suave">Aún no hay costos registrados para este trabajo.</p>
      )}

      {pendientesDeTraer > 0 && (
        <div className="rounded-lg border border-acento/30 bg-acento/5 p-3">
          <p>
            La cotización tiene {pendientesDeTraer === 1 ? '1 costo' : `${pendientesDeTraer} costos`} de proveedores
            que aún no se han registrado.
          </p>
          <Boton variante="secundario" className="mt-2" onClick={() => setPanel({ tipo: 'sugeridos' })}>
            Traer los costos de la cotización
          </Boton>
        </div>
      )}

      {costos.length > 0 && (
        <ul className="divide-y divide-borde">
          {costos.map((c) => {
            const estado = ESTADOS_PAGO[c.estado_pago]
            return (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={!puedeEditar}
                  onClick={() => setPanel({ tipo: 'editar', costo: c })}
                  className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left enabled:hover:bg-sutil disabled:cursor-default"
                  aria-label={`${c.proveedor_nombre}, ${c.categoria_nombre}, ${formatoPesos(c.valor)}, ${estado.etiqueta}`}
                >
                  <span>
                    <strong>{c.proveedor_nombre}</strong>
                    <span className="block text-sm text-tinta-suave">
                      {[c.categoria_nombre, c.descripcion].filter(Boolean).join(' · ')}
                      {c.vencimiento && c.estado_pago !== 'PAGADO' ? ` · vence ${formatoFecha(c.vencimiento)}` : ''}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums">{formatoPesos(c.valor)}</span>
                    <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {puedeAgregar && (
        <Boton variante="secundario" onClick={() => setPanel({ tipo: 'nuevo' })}>
          Agregar un costo
        </Boton>
      )}

      {panel?.tipo === 'nuevo' && (
        <PanelCosto proyecto={datosProyecto} onCerrar={() => setPanel(null)} onListo={listo} />
      )}
      {panel?.tipo === 'editar' && (
        <PanelCosto proyecto={datosProyecto} costo={panel.costo} onCerrar={() => setPanel(null)} onListo={listo} />
      )}
      {panel?.tipo === 'sugeridos' && sugeridos && (
        <PanelSugeridos
          proyecto={datosProyecto}
          sugeridos={sugeridos}
          onCerrar={() => setPanel(null)}
          onListo={listo}
        />
      )}
    </section>
  )
}
