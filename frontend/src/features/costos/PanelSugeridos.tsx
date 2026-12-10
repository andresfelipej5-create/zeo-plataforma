import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EntradaDinero } from '../../components/CampoDinero'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import { useRegistrarCostos } from './api'
import type { CostoSugerido } from './types'

interface Props {
  proyecto: { id: number; nombre: string }
  sugeridos: CostoSugerido[]
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

interface Fila extends CostoSugerido {
  elegido: boolean
}

/**
 * Trae los costos de la cotización aprobada: uno por proveedor y concepto, con el costo que se estimó.
 * La persona revisa, corrige el valor si el proveedor cobró distinto y registra los que quiera.
 */
export function PanelSugeridos({ proyecto, sugeridos, onCerrar, onListo }: Props) {
  const registrar = useRegistrarCostos()
  const [filas, setFilas] = useState<Fila[]>(() =>
    sugeridos.map((s) => ({ ...s, elegido: !s.ya_registrado && s.proveedor_activo && aCentavos(s.valor) > 0n })),
  )
  const [error, setError] = useState<string | null>(null)
  const elegidas = filas.filter((f) => f.elegido)
  const sinValor = elegidas.filter((f) => aCentavos(f.valor) === 0n)
  const total = sumarDecimales(elegidas.map((f) => f.valor))

  const cambiar = (i: number, cambios: Partial<Fila>) =>
    setFilas((fs) => fs.map((f, j) => (j === i ? { ...f, ...cambios } : f)))

  async function enviar() {
    setError(null)
    try {
      await registrar.mutateAsync({
        proyecto: proyecto.id,
        costos: elegidas.map(({ proveedor, categoria, descripcion, valor, fecha }) => ({
          proveedor,
          categoria,
          descripcion,
          valor,
          fecha,
        })),
      })
      onListo(
        elegidas.length === 1
          ? `Listo: se registró 1 costo por ${formatoPesos(total)}.`
          : `Listo: se registraron ${elegidas.length} costos por ${formatoPesos(total)} en total.`,
      )
    } catch (e) {
      setError(erroresDeApi(e).general)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo="Traer los costos de la cotización"
      subtitulo={`Lo que se planeó pagarle a cada proveedor en ${proyecto.nombre}. Revise los valores antes de registrar.`}
      onCerrar={onCerrar}
    >
      <div className="space-y-4">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        <ul className="space-y-3">
          {filas.map((f, i) => {
            const bloqueada = !f.proveedor_activo
            return (
              <li key={`${f.proveedor}-${f.categoria}`} className="rounded-xl border border-borde p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 accent-acento"
                    checked={f.elegido}
                    disabled={bloqueada}
                    onChange={(e) => cambiar(i, { elegido: e.target.checked })}
                  />
                  <span>
                    <strong>{f.proveedor_nombre}</strong> · {f.categoria_nombre}
                    {f.descripcion && <span className="block text-sm text-tinta-suave">{f.descripcion}</span>}
                  </span>
                </label>
                <div className="mt-3 pl-8">
                  <EntradaDinero
                    aria-label={`Valor para ${f.proveedor_nombre}, ${f.categoria_nombre}`}
                    valor={f.valor === '0.00' ? '' : f.valor}
                    onCambio={(v) => cambiar(i, { valor: v, elegido: !bloqueada && (f.elegido || aCentavos(v) > 0n) })}
                    disabled={bloqueada}
                  />
                  {f.ya_registrado && (
                    <p className="mt-1 text-sm text-alerta">Ya registró un costo de este proveedor y concepto.</p>
                  )}
                  {f.items_sin_costo > 0 && (
                    <p className="mt-1 text-sm text-alerta">
                      La cotización no tenía el costo de {f.items_sin_costo === 1 ? '1 ítem' : `${f.items_sin_costo} ítems`}
                      : escriba cuánto cobra.
                    </p>
                  )}
                  {bloqueada && <p className="mt-1 text-sm text-tinta-suave">El proveedor está desactivado.</p>}
                </div>
              </li>
            )
          })}
        </ul>
        {elegidas.length > 0 && (
          <p className="rounded-lg bg-fondo p-3" aria-live="polite">
            Se {elegidas.length === 1 ? 'registrará 1 costo' : `registrarán ${elegidas.length} costos`} por{' '}
            <strong>{formatoPesos(total)}</strong>.
            {sinValor.length > 0 && ' Falta el valor de alguno.'}
          </p>
        )}
        <Boton
          onClick={() => void enviar()}
          disabled={elegidas.length === 0 || sinValor.length > 0}
          cargando={registrar.isPending}
        >
          Registrar los costos elegidos
        </Boton>
      </div>
    </PanelLateral>
  )
}
