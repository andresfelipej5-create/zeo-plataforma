import { useState, type FormEvent } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { Casilla } from '../../components/Casilla'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { CampoSelect } from '../../components/CampoSelect'
import { useCategorias } from '../catalogos/api'
import { TIPOS_DOCUMENTO, type TipoDocumento } from '../terceros/documento'
import { CONDICIONES_PAGO, type CondicionPago, type DatosProveedor } from './types'

interface Props {
  inicial: DatosProveedor
  onGuardar: (datos: DatosProveedor) => Promise<void>
  soloLectura?: boolean
  textoBoton?: string
}

const SIN_ERRORES: ErroresFormulario = { campos: {}, general: null }

/** Formulario de proveedor. Sin datos bancarios ni personales (pendiente P-22). */
export function ProveedorForm({ inicial, onGuardar, soloLectura = false, textoBoton = 'Guardar' }: Props) {
  const { data: categorias = [] } = useCategorias()
  const [datos, setDatos] = useState(inicial)
  const [diasCredito, setDiasCredito] = useState(inicial.dias_credito === null ? '' : String(inicial.dias_credito))
  const [errores, setErrores] = useState<ErroresFormulario>(SIN_ERRORES)
  const [guardando, setGuardando] = useState(false)

  const cambiar = <K extends keyof DatosProveedor>(campo: K, valor: DatosProveedor[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }))
  const e = errores.campos

  function alternarCategoria(id: number) {
    cambiar(
      'categorias',
      datos.categorias.includes(id) ? datos.categorias.filter((c) => c !== id) : [...datos.categorias, id],
    )
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    setErrores(SIN_ERRORES)
    setGuardando(true)
    try {
      await onGuardar({ ...datos, dias_credito: diasCredito === '' ? null : Number(diasCredito) })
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
          ayuda="Persona o empresa que presta servicios o equipos."
          value={datos.nombre}
          onChange={(ev) => cambiar('nombre', ev.target.value)}
          error={e.nombre}
          maxLength={150}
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

        <div className="grid gap-5 sm:grid-cols-2">
          <CampoSelect
            etiqueta="¿Cómo se le paga?"
            opcionVacia="Sin definir"
            opciones={CONDICIONES_PAGO}
            value={datos.condicion_pago}
            onChange={(ev) => cambiar('condicion_pago', ev.target.value as CondicionPago | '')}
            error={e.condicion_pago}
          />
          <CampoTexto
            etiqueta="Días de crédito"
            type="number"
            min={0}
            inputMode="numeric"
            obligatorio={datos.condicion_pago === 'DIAS_CREDITO'}
            ayuda="Con esto se calcula cuándo vence lo que se le debe."
            value={diasCredito}
            onChange={(ev) => setDiasCredito(ev.target.value)}
            error={e.dias_credito}
          />
        </div>

        <fieldset>
          <legend className="mb-1 text-sm font-medium text-tinta">¿Qué presta?</legend>
          <div className="grid grid-cols-2 gap-x-6 sm:grid-cols-3">
            {categorias.map((c) => (
              <Casilla
                key={c.id}
                etiqueta={c.nombre}
                checked={datos.categorias.includes(c.id)}
                onChange={() => alternarCategoria(c.id)}
              />
            ))}
          </div>
          {e.categorias && <p className="mt-1 text-sm text-peligro">{e.categorias}</p>}
        </fieldset>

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
