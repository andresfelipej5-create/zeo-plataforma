import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useOtrosImpuestos } from './api'
import { ListaObligaciones, Seccion } from './comunes'
import { DESCRIPCION_IMPUESTO } from './textos'
import { NOMBRE_IMPUESTO, type Aplicable, type Obligacion } from './types'

const APLICA = {
  si: { etiqueta: 'Te aplica', tono: 'exito' },
  no: { etiqueta: 'No te aplica', tono: 'neutro' },
  por_validar: { etiqueta: 'Por confirmar', tono: 'alerta' },
} as const

/**
 * Otros impuestos (renta, autorretención, reteIVA, ICA, reteICA, INC): cuáles aplican según el perfil, por qué, qué
 * dato falta y las obligaciones de cada uno. El IVA y la retención en la fuente tienen su propia pestaña.
 */
export function VistaOtros({
  empresa,
  hoy,
  abrirObligacion,
  irAPerfil,
}: {
  empresa: CodigoEmpresa
  hoy: string
  abrirObligacion: (o: Obligacion) => void
  irAPerfil: () => void
}) {
  const { data, isPending, isError, error, refetch } = useOtrosImpuestos(empresa)
  if (isError) return <ErrorCarga error={error} que="los otros impuestos" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />
  const otros = data.aplicables.filter((a) => a.impuesto !== 'IVA' && a.impuesto !== 'RETEFUENTE')
  const ordenados = [...otros].sort((a, b) => orden(a) - orden(b))

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {ordenados.map((a) => {
        const lista = data.obligaciones.filter((o) => o.impuesto === a.impuesto)
        return (
          <Seccion
            key={a.impuesto}
            titulo={NOMBRE_IMPUESTO[a.impuesto] ?? a.impuesto}
            ayuda={DESCRIPCION_IMPUESTO[a.impuesto]}
            acciones={<Insignia tono={APLICA[a.aplica].tono}>{APLICA[a.aplica].etiqueta}</Insignia>}
          >
            <p className="text-tinta-suave">{a.motivo}</p>
            {a.falta.length > 0 && (
              <div className="mt-2 text-sm">
                <p className="font-medium">Falta para calcularlo:</p>
                <ul className="list-disc pl-5 text-tinta-suave">
                  {a.falta.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
                <button type="button" className="mt-1 text-acento underline-offset-4 hover:underline" onClick={irAPerfil}>
                  Completar en «Mi perfil»
                </button>
              </div>
            )}
            {a.aplica !== 'no' && (
              <div className="mt-3">
                <ListaObligaciones
                  obligaciones={lista}
                  hoy={hoy}
                  onElegir={abrirObligacion}
                  vacio="Sin obligaciones creadas. Genéralas desde el calendario."
                />
              </div>
            )}
          </Seccion>
        )
      })}
    </div>
  )
}

function orden(a: Aplicable): number {
  return a.aplica === 'si' ? 0 : a.aplica === 'por_validar' ? 1 : 2
}
