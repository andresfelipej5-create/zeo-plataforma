import { useState, type FormEvent } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { CampoSelect } from '../../components/CampoSelect'
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../terceros/documento'
import type { DatosCliente } from './types'

interface Props {
  inicial: DatosCliente
  /** Debe lanzar el error de la API si no se pudo guardar (para mostrarlo en los campos). */
  onGuardar: (datos: DatosCliente) => Promise<void>
  soloLectura?: boolean
  textoBoton?: string
}

const SIN_ERRORES: ErroresFormulario = { campos: {}, general: null }

/** Formulario de cliente (crear y editar). Una columna, botón principal abajo (UX_UI.md §4). */
export function ClienteForm({ inicial, onGuardar, soloLectura = false, textoBoton = 'Guardar' }: Props) {
  const [datos, setDatos] = useState(inicial)
  const [diasPago, setDiasPago] = useState(inicial.dias_pago === null ? '' : String(inicial.dias_pago))
  const [errores, setErrores] = useState<ErroresFormulario>(SIN_ERRORES)
  const [guardando, setGuardando] = useState(false)

  const cambiar = <K extends keyof DatosCliente>(campo: K, valor: DatosCliente[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }))
  const e = errores.campos

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    setErrores(SIN_ERRORES)
    setGuardando(true)
    try {
      await onGuardar({ ...datos, dias_pago: diasPago === '' ? null : Number(diasPago) })
    } catch (error) {
      setErrores(erroresDeApi(error))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="max-w-2xl space-y-5" noValidate>
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}

      <fieldset disabled={soloLectura} className="space-y-5">
        <CampoTexto
          etiqueta="Nombre"
          obligatorio
          ayuda="Como lo conocen en ZËO (p. ej. el nombre de la agencia o productora)."
          value={datos.nombre}
          onChange={(ev) => cambiar('nombre', ev.target.value)}
          error={e.nombre}
          maxLength={150}
        />
        <CampoTexto
          etiqueta="Razón social"
          value={datos.razon_social}
          onChange={(ev) => cambiar('razon_social', ev.target.value)}
          error={e.razon_social}
          maxLength={200}
        />

        <div className="grid gap-5 sm:grid-cols-[1fr_1.4fr_6rem]">
          <CampoSelect
            etiqueta="Tipo de documento"
            opcionVacia="Sin documento"
            opciones={TIPOS_DOCUMENTO}
            value={datos.tipo_documento}
            onChange={(ev) => cambiar('tipo_documento', ev.target.value as TipoDocumento | '')}
            error={e.tipo_documento}
          />
          <CampoTexto
            etiqueta="Número"
            inputMode="numeric"
            value={datos.numero_documento}
            onChange={(ev) => cambiar('numero_documento', ev.target.value)}
            error={e.numero_documento}
            maxLength={20}
          />
          <CampoTexto
            etiqueta="DV"
            inputMode="numeric"
            ayuda={datos.tipo_documento === 'NIT' ? 'Se calcula solo' : undefined}
            value={datos.digito_verificacion}
            onChange={(ev) => cambiar('digito_verificacion', ev.target.value)}
            error={e.digito_verificacion}
            maxLength={1}
            disabled={datos.tipo_documento !== 'NIT'}
          />
        </div>

        <CampoTexto
          etiqueta="Plazo de pago (días)"
          type="number"
          min={0}
          inputMode="numeric"
          ayuda="Cuántos días suele tardar en pagar. Déjelo vacío si no lo sabe."
          value={diasPago}
          onChange={(ev) => setDiasPago(ev.target.value)}
          error={e.dias_pago}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <CampoTexto
            etiqueta="Correo"
            type="email"
            value={datos.email}
            onChange={(ev) => cambiar('email', ev.target.value)}
            error={e.email}
          />
          <CampoTexto
            etiqueta="Teléfono"
            type="tel"
            value={datos.telefono}
            onChange={(ev) => cambiar('telefono', ev.target.value)}
            error={e.telefono}
            maxLength={30}
          />
        </div>

        <AreaTexto
          etiqueta="Notas"
          value={datos.notas}
          onChange={(ev) => cambiar('notas', ev.target.value)}
          error={e.notas}
        />
      </fieldset>

      {!soloLectura && (
        <div className="flex justify-end">
          <Boton type="submit" cargando={guardando}>
            {textoBoton}
          </Boton>
        </div>
      )}
    </form>
  )
}
