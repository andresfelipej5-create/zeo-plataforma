import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Dialogo } from '../../components/Dialogo'
import { useCambiarEstadoProyecto, type AccionEstado } from './api'
import type { EstadoProyecto } from './types'

/** Qué botones ve cada estado (cancelar va de último y discreto: es la acción menos común) (las mismas transiciones que valida el servidor, D-20). */
const ACCIONES: Record<EstadoProyecto, AccionEstado[]> = {
  PROGRAMADO: ['iniciar', 'realizar', 'cancelar'],
  EN_CURSO: ['realizar', 'cancelar', 'reabrir'],
  REALIZADO: ['reabrir'],
  CANCELADO: ['reabrir'],
}

const TEXTOS: Record<
  AccionEstado,
  { boton: string; listo: string; variante: 'principal' | 'secundario' | 'fantasma' }
> = {
  iniciar: { boton: 'Empezó el trabajo', listo: 'El trabajo quedó en curso.', variante: 'secundario' },
  realizar: { boton: 'Marcar como realizado', listo: 'El trabajo quedó realizado.', variante: 'principal' },
  cancelar: { boton: 'Cancelar el trabajo', listo: 'El trabajo quedó cancelado.', variante: 'fantasma' },
  reabrir: { boton: 'Volver a programado', listo: 'El trabajo volvió a programado.', variante: 'secundario' },
}

interface Props {
  proyecto: { id: number; estado: EstadoProyecto; nombre: string }
  onListo: (mensaje: string) => void
}

/** Botones para mover el trabajo de estado: programado → en curso → realizado, cancelar o corregir (E3-4). */
export function AccionesEstado({ proyecto, onListo }: Props) {
  const cambiar = useCambiarEstadoProyecto()
  const [confirmando, setConfirmando] = useState<AccionEstado | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function aplicar(accion: AccionEstado) {
    setError(null)
    try {
      await cambiar.mutateAsync({ id: proyecto.id, accion })
      setConfirmando(null)
      onListo(TEXTOS[accion].listo)
    } catch (e) {
      setConfirmando(null)
      setError(erroresDeApi(e).general)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Estado del trabajo">
        {ACCIONES[proyecto.estado].map((accion) => (
          <Boton
            key={accion}
            variante={TEXTOS[accion].variante}
            cargando={cambiar.isPending && cambiar.variables?.accion === accion}
            onClick={() => (accion === 'cancelar' ? setConfirmando(accion) : void aplicar(accion))}
          >
            {TEXTOS[accion].boton}
          </Boton>
        ))}
      </div>
      {error && <Aviso tono="peligro">{error}</Aviso>}
      <Dialogo
        abierto={confirmando === 'cancelar'}
        titulo="¿Cancelar este trabajo?"
        textoConfirmar="Sí, cancelarlo"
        textoCancelar="No"
        peligro
        cargando={cambiar.isPending}
        onCancelar={() => setConfirmando(null)}
        onConfirmar={() => void aplicar('cancelar')}
      >
        «{proyecto.nombre}» deja de contar en lo programado y no se le podrán registrar facturas. Sus datos se conservan
        y puedes volver a programarlo.
      </Dialogo>
    </div>
  )
}
