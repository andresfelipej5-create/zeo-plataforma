import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { Dialogo } from '../../components/Dialogo'
import { CargandoFicha } from '../../components/CargandoFicha'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { EnlaceVolver } from '../../components/EnlaceVolver'
import { notificar } from '../../components/notificar'
import { Insignia } from '../../components/Insignia'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useEmpresa } from '../empresa/EmpresaContext'
import { useAccionCotizacion, useCotizacion, useGuardarCotizacion } from './api'
import { CotizacionEditor } from './CotizacionEditor'
import { editorDesdeCotizacion, editorVacio, resumenGuardado } from './datosEditor'
import { FasesCotizacion } from './FasesCotizacion'
import { ACCIONES_POR_ESTADO, ESTADOS, type AccionCotizacion, type Cotizacion } from './types'

const volver = <EnlaceVolver a="/cotizaciones" texto="Cotizaciones" />

const TEXTOS_ACCION: Record<
  AccionCotizacion,
  { titulo: string; confirmar: string; peligro?: boolean; listo: string; detalle: (c: Cotizacion) => string }
> = {
  enviar: {
    titulo: '¿Ya se la envió al cliente?',
    confirmar: 'Sí, ya la envié',
    listo: 'Marcada como enviada. Cuando el cliente responda, márcala como aprobada o rechazada.',
    detalle: (c) =>
      `La cotización N.º ${c.numero} por ${formatoPesos(c.total)} quedará como enviada y ya no se podrá editar. ` +
      'Si luego hay que cambiarla, se duplica.',
  },
  aprobar: {
    titulo: '¿El cliente aprobó la cotización?',
    confirmar: 'Sí, la aprobó',
    listo: '¡Cotización aprobada! Se creó su proyecto.',
    detalle: (c) =>
      `La cotización N.º ${c.numero} por ${formatoPesos(c.total)} quedará aprobada con fecha de hoy ` +
      'y se creará su proyecto automáticamente.',
  },
  rechazar: {
    titulo: '¿El cliente rechazó la cotización?',
    confirmar: 'Sí, la rechazó',
    peligro: true,
    listo: 'Cotización marcada como rechazada. Queda en el historial.',
    detalle: (c) => `La cotización N.º ${c.numero} quedará como rechazada. No se borra: se conserva en el historial.`,
  },
  anular: {
    titulo: '¿Anular esta cotización?',
    confirmar: 'Sí, anular',
    peligro: true,
    listo: 'Cotización anulada.',
    detalle: (c) =>
      `La cotización N.º ${c.numero} quedará anulada (por ejemplo, si se hizo por error). ` +
      'No se borra y deja de contar en los totales.',
  },
}

/** Crear (/cotizaciones/nueva[?cliente=]) o ver/editar (/cotizaciones/:id) una cotización. */
export function CotizacionFichaPage() {
  const { id } = useParams()
  const [parametros] = useSearchParams()
  const esNueva = id === undefined
  const cotizacionId = esNueva ? null : Number(id)
  const navegar = useNavigate()
  const { empresa } = useEmpresa()
  const puedeCrear = usePermiso('cotizaciones.add_cotizacion')
  const puedeEditar = usePermiso('cotizaciones.change_cotizacion')
  const puedeAnular = usePermiso('cotizaciones.delete_cotizacion')
  const { data: cotizacion, isPending, isError, error: errorCarga, refetch } = useCotizacion(cotizacionId)
  const guardar = useGuardarCotizacion()
  const accion = useAccionCotizacion()
  const [confirmando, setConfirmando] = useState<AccionCotizacion | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const [pendientes, setPendientes] = useState(false)
  /** Al aprobar: cuándo empieza el trabajo (opcional; con ella el proyecto queda en su mes). */
  const [inicioTrabajo, setInicioTrabajo] = useState('')
  const [nueva] = useState(() => {
    const cliente = Number(parametros.get('cliente'))
    return editorVacio(empresa, cliente > 0 ? cliente : null)
  })

  if (esNueva) {
    if (!puedeCrear) return <Aviso tono="peligro">No tienes permiso para crear cotizaciones.</Aviso>
    return (
      <>
        <EncabezadoPagina
          titulo="Nueva cotización"
          volver={volver}
          descripcion="Llena los 4 pasos. Los totales se calculan solos a la derecha."
        />
        <CotizacionEditor
          inicial={nueva}
          textoBoton="Guardar cotización"
          onGuardar={async (cuerpo) => {
            const creada = await guardar.mutateAsync({ cuerpo })
            navegar(`/cotizaciones/${creada.id}?creada=1`, { replace: true })
          }}
        />
      </>
    )
  }

  if (isPending) return <CargandoFicha />
  if (isError || !cotizacion) return <ErrorCarga error={errorCarga} que="la cotización" onReintentar={refetch} />

  const editable = cotizacion.estado === 'BORRADOR' && puedeEditar
  const acciones = puedeEditar
    ? ACCIONES_POR_ESTADO[cotizacion.estado].filter((a) => a !== 'anular' || puedeAnular)
    : []
  const textos = confirmando ? TEXTOS_ACCION[confirmando] : null
  const recienCreada = parametros.get('creada') === '1'

  async function ejecutar(a: AccionCotizacion) {
    setErrorAccion(null)
    try {
      const cuerpo = a === 'aprobar' && inicioTrabajo ? { fecha_inicio: inicioTrabajo } : undefined
      await accion.mutateAsync({ id: cotizacion!.id, accion: a, cuerpo })
      notificar(
        a === 'aprobar' && cotizacion!.version_anterior
          ? '¡Versión aprobada! Reemplazó a la anterior y el proyecto quedó con el valor nuevo.'
          : TEXTOS_ACCION[a].listo,
      )
      setInicioTrabajo('')
    } catch (e) {
      setErrorAccion(erroresDeApi(e).general)
    } finally {
      setConfirmando(null)
    }
  }

  async function copiar(tipo: 'duplicar' | 'ajustar') {
    setErrorAccion(null)
    try {
      const copia = await accion.mutateAsync({ id: cotizacion!.id, accion: tipo })
      navegar(`/cotizaciones/${copia.id}?creada=1`)
    } catch (e) {
      setErrorAccion(erroresDeApi(e).general)
    }
  }
  const duplicar = () => copiar('duplicar')

  const imprimir = () => navegar(`/cotizaciones/${cotizacion.id}/documento`)

  return (
    <>
      <EncabezadoPagina
        titulo={`Cotización N.º ${cotizacion.numero}`}
        volver={volver}
        resumen={
          <span className="flex flex-wrap items-center gap-2">
            <Insignia tono={ESTADOS[cotizacion.estado].tono}>{ESTADOS[cotizacion.estado].etiqueta}</Insignia>
            <span>
              {cotizacion.cliente_nombre} · {formatoFecha(cotizacion.fecha)} · {formatoPesos(cotizacion.total)}
            </span>
          </span>
        }
        acciones={
          <>
            <Boton variante="secundario" icono="imprimir" onClick={imprimir} disabled={pendientes}>
              Ver e imprimir
            </Boton>
            {puedeCrear && (
              <Boton variante="secundario" icono="copiar" disabled={accion.isPending} onClick={() => void duplicar()}>
                Duplicar
              </Boton>
            )}
          </>
        }
      />
      {recienCreada && (
        <div className="mb-4">
          <Aviso tono="exito">
            Cotización N.º {cotizacion.numero} guardada. Revísala y, cuando esté lista, sigue el paso de abajo.
          </Aviso>
        </div>
      )}
      {errorAccion && (
        <div className="mb-4">
          <Aviso tono="peligro">{errorAccion}</Aviso>
        </div>
      )}

      <FasesCotizacion
        cotizacion={cotizacion}
        acciones={acciones}
        onAccion={setConfirmando}
        onImprimir={imprimir}
        onDuplicar={puedeCrear ? () => void duplicar() : undefined}
        onAjustar={puedeCrear && puedeEditar ? () => void copiar('ajustar') : undefined}
        bloqueado={pendientes}
        ocupado={accion.isPending}
      />

      {cotizacion.versiones.length > 0 && (
        <section
          aria-label="Versiones"
          className="mb-6 rounded-xl border border-borde bg-superficie p-5 shadow-tarjeta"
        >
          <h2 className="mb-2 font-semibold">Versiones</h2>
          <ul className="divide-y divide-borde">
            {cotizacion.versiones.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                {v.id === cotizacion.id ? (
                  <strong>{v.numero} (esta)</strong>
                ) : (
                  <Link to={`/cotizaciones/${v.id}`} className="text-acento hover:underline">
                    {v.numero}
                  </Link>
                )}
                <span className="flex items-center gap-3 text-sm">
                  <span className="tabular-nums">{formatoPesos(v.total_antes_iva)} antes de IVA</span>
                  <Insignia tono={ESTADOS[v.estado].tono}>{ESTADOS[v.estado].etiqueta}</Insignia>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CotizacionEditor
        key={cotizacion.actualizado_en}
        inicial={editorDesdeCotizacion(cotizacion)}
        numero={cotizacion.numero}
        soloLectura={!editable}
        totalesGuardados={resumenGuardado(cotizacion)}
        textoBoton="Guardar cambios"
        onCambiosPendientes={setPendientes}
        onGuardar={async (cuerpo) => {
          await guardar.mutateAsync({ id: cotizacion.id, cuerpo })
          notificar('Cambios guardados.')
        }}
      />

      {acciones.includes('anular') && (
        <div className="mt-8 border-t border-borde pt-4 text-right">
          <Boton variante="enlace" className="text-peligro" onClick={() => setConfirmando('anular')}>
            Anular esta cotización
          </Boton>
        </div>
      )}

      <Dialogo
        abierto={confirmando !== null}
        titulo={textos?.titulo ?? ''}
        textoConfirmar={textos?.confirmar ?? ''}
        peligro={textos?.peligro}
        cargando={accion.isPending}
        onCancelar={() => setConfirmando(null)}
        onConfirmar={() => confirmando && void ejecutar(confirmando)}
      >
        <p>{textos?.detalle(cotizacion)}</p>
        {confirmando === 'aprobar' && cotizacion.version_anterior && (
          <p className="mt-2">
            Es una versión nueva: la anterior quedará reemplazada y el proyecto tomará este valor (
            {formatoPesos(cotizacion.total_antes_iva)} antes de IVA). Las fechas del proyecto se mantienen si no pone
            otras.
          </p>
        )}
        {confirmando === 'aprobar' && (
          <div className="mt-4 text-tinta">
            <CampoFecha
              etiqueta="¿Cuándo empieza el trabajo?"
              valor={inicioTrabajo}
              onCambio={setInicioTrabajo}
              ayuda="Opcional. Si aún no lo sabes, déjala vacía: la puedes poner después en el proyecto."
            />
          </div>
        )}
      </Dialogo>
    </>
  )
}
