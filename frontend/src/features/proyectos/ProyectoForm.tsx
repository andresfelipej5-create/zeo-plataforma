import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { EntradaDinero } from '../../components/CampoDinero'
import { Ayuda } from '../../components/Ayuda'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { Icono } from '../../components/Icono'
import { Desplegable } from '../../components/Desplegable'
import { sumarDecimales } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import { useCategorias } from '../catalogos/api'
import { SelectorCliente } from '../cotizaciones/SelectorCliente'
import { OPCIONES_EMPRESA, type CodigoEmpresa } from '../empresa/EmpresaContext'
import { cuerpoProyecto } from './api'
import { NOMBRES_MES, type DatosProyecto, type LineaDesglose } from './types'

interface Props {
  inicial: DatosProyecto
  clienteNombre?: string
  /** Proyecto nuevo: se elige la empresa. Existente: la empresa no cambia. */
  esNuevo: boolean
  /** Si viene de una cotización aprobada, su valor y su cliente no se cambian aquí. */
  cotizacion?: { id: number; numero: string } | null
  /** Valor neto guardado (lo calculó el servidor). */
  valorGuardado?: string
  soloLectura?: boolean
  textoBoton: string
  onGuardar: (cuerpo: Record<string, unknown>) => Promise<void>
}

const ANIO_ACTUAL = new Date().getFullYear()
const ANIOS = Array.from({ length: 8 }, (_, i) => String(ANIO_ACTUAL + 1 - i)).map((a) => ({ valor: a, etiqueta: a }))
const MESES = NOMBRES_MES.map((nombre, i) => ({ valor: String(i + 1), etiqueta: nombre }))

/** Datos de un proyecto: quién, qué, cuándo y (si no viene de cotización) cuánto por concepto. */
export function ProyectoForm({
  inicial,
  clienteNombre,
  esNuevo,
  cotizacion,
  valorGuardado,
  soloLectura = false,
  textoBoton,
  onGuardar,
}: Props) {
  const [datos, setDatos] = useState(inicial)
  const [nombreCliente, setNombreCliente] = useState(clienteNombre ?? '')
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const [guardando, setGuardando] = useState(false)
  const { data: categorias } = useCategorias()
  const deCotizacion = Boolean(cotizacion)
  const cambiar = (cambios: Partial<DatosProyecto>) => setDatos((d) => ({ ...d, ...cambios }))
  const error = (campo: string) => errores.campos[campo] ?? null

  function cambiarLinea(i: number, cambios: Partial<LineaDesglose>) {
    cambiar({ desglose: datos.desglose.map((l, j) => (j === i ? { ...l, ...cambios } : l)) })
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErrores({ campos: {}, general: null })
    setGuardando(true)
    try {
      await onGuardar(cuerpoProyecto(datos, !deCotizacion))
    } catch (err) {
      setErrores(erroresDeApi(err))
    } finally {
      setGuardando(false)
    }
  }

  const usados = new Set(datos.desglose.map((l) => l.categoria))
  const totalDesglose = sumarDecimales(datos.desglose.map((l) => l.valor))

  return (
    <form onSubmit={(e) => void enviar(e)} className="space-y-6" noValidate>
      {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}

      <fieldset
          disabled={soloLectura}
          // La leyenda flota para quedar dentro de la tarjeta (no montada sobre el borde, como en el resto de formularios).
          className="space-y-4 rounded-xl border border-borde bg-superficie p-5 [&>*:not(legend)]:clear-both"
        >
        <legend className="float-left mb-3 w-full text-lg font-semibold">¿Para quién y qué trabajo es?</legend>
        {esNuevo && (
          <CampoSelect
            etiqueta="Empresa que hace el trabajo"
            opciones={OPCIONES_EMPRESA.filter((o) => o.valor !== 'AMBAS')}
            value={datos.empresa}
            onChange={(e) => cambiar({ empresa: e.target.value as CodigoEmpresa })}
            error={error('empresa')}
          />
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <SelectorCliente
            valor={datos.cliente}
            etiquetaValor={nombreCliente}
            disabled={soloLectura || deCotizacion}
            error={error('cliente')}
            onCambio={(id, nombre) => {
              cambiar({ cliente: id })
              setNombreCliente(nombre)
            }}
          />
          <CampoTexto
            etiqueta="Marca o referencia"
            placeholder="Ej.: la marca del producto"
            value={datos.referencia}
            onChange={(e) => cambiar({ referencia: e.target.value })}
            error={error('referencia')}
          />
        </div>
        <CampoTexto
          etiqueta="¿Qué trabajo es?"
          placeholder="Ej.: fotos de producto en estudio"
          value={datos.descripcion}
          onChange={(e) => cambiar({ descripcion: e.target.value })}
          error={error('descripcion')}
        />
      </fieldset>

      <fieldset
          disabled={soloLectura}
          // La leyenda flota para quedar dentro de la tarjeta (no montada sobre el borde, como en el resto de formularios).
          className="space-y-4 rounded-xl border border-borde bg-superficie p-5 [&>*:not(legend)]:clear-both"
        >
        <legend className="float-left mb-3 w-full text-lg font-semibold">¿Cuándo es?</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <CampoFecha
            etiqueta="Empieza el"
            valor={datos.fecha_inicio}
            onCambio={(v) => cambiar({ fecha_inicio: v })}
            error={error('fecha_inicio')}
            ayuda="El mes del proyecto se toma de esta fecha. Si aún no sabes el día, déjala vacía y elige el mes."
          />
          <CampoFecha
            etiqueta="Termina el"
            valor={datos.fecha_fin}
            min={datos.fecha_inicio || undefined}
            onCambio={(v) => cambiar({ fecha_fin: v })}
            error={error('fecha_fin')}
            ayuda="Opcional. Si es un solo día, déjala vacía."
          />
        </div>
        {!datos.fecha_inicio && (
          <div className="grid gap-4 md:grid-cols-2">
            <CampoSelect
              etiqueta="Mes del trabajo"
              obligatorio
              opcionVacia="Elige el mes"
              opciones={MESES}
              value={datos.mes}
              onChange={(e) => cambiar({ mes: e.target.value })}
              error={error('mes')}
            />
            <CampoSelect
              etiqueta="Año"
              obligatorio
              opcionVacia="Elige el año"
              opciones={ANIOS}
              value={datos.anio}
              onChange={(e) => cambiar({ anio: e.target.value })}
              error={error('anio')}
            />
          </div>
        )}
      </fieldset>

      <section className="space-y-4 rounded-xl border border-borde bg-superficie p-5" aria-label="Valor del proyecto">
        <div className="flex items-center gap-1">
          <h2 className="text-lg font-semibold">¿Cuánto vale? (antes de IVA)</h2>
          <Ayuda sobre="Valor del proyecto">
            {deCotizacion
              ? 'Viene de la cotización y no se cambia aquí. Si el trabajo cambió, abre la cotización y usa «Ajustar»: al aprobar la nueva versión, este proyecto se actualiza solo.'
              : 'Escribe cuánto se cobra por cada concepto. El valor del proyecto es la suma.'}
          </Ayuda>
        </div>
        {deCotizacion ? (
          <>
            <p className="text-tinta-suave">
              De la cotización{' '}
              <Link to={`/cotizaciones/${cotizacion!.id}`} className="text-acento hover:underline">
                N.º {cotizacion!.numero}
              </Link>
            </p>
            <TablaDesglose lineas={inicial.desglose} total={valorGuardado ?? '0'} />
          </>
        ) : (
          <>

            {datos.desglose.length > 0 && (
              <ul className="space-y-3">
                {datos.desglose.map((linea, i) => (
                  <li key={i} className="grid items-start gap-3 sm:grid-cols-[1fr_14rem_auto]">
                    <Desplegable
                      aria-label={`Concepto ${i + 1}`}
                      error={error(`desglose.${i}.categoria`)}
                      value={linea.categoria ?? ''}
                      onChange={(e) => cambiarLinea(i, { categoria: e.target.value ? Number(e.target.value) : null })}
                    >
                      <option value="">Elige el concepto</option>
                      {(categorias ?? [])
                        .filter((c) => c.id === linea.categoria || !usados.has(c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                    </Desplegable>
                    <EntradaDinero
                      aria-label={`Valor del concepto ${i + 1}`}
                      valor={linea.valor}
                      onCambio={(v) => cambiarLinea(i, { valor: v })}
                      error={error(`desglose.${i}.valor`)}
                    />
                    {!soloLectura && (
                      <Boton
                        variante="secundario"
                        aria-label={`Quitar concepto ${i + 1}`}
                        onClick={() => cambiar({ desglose: datos.desglose.filter((_, j) => j !== i) })}
                      >
                        <Icono nombre="basura" className="size-4" />
                      </Boton>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {error('desglose') && <p className="text-sm text-peligro">{error('desglose')}</p>}
            {!soloLectura && (
              <Boton
                variante="secundario"
                onClick={() => cambiar({ desglose: [...datos.desglose, { categoria: null, valor: '' }] })}
              >
                <Icono nombre="mas" className="size-4" />
                Agregar concepto
              </Boton>
            )}
            <p className="flex items-baseline justify-between border-t border-borde pt-3 text-lg">
              <span>Valor del proyecto</span>
              <strong className="tabular-nums">
                {formatoPesos(datos.desglose.length ? totalDesglose : (valorGuardado ?? '0'))}
              </strong>
            </p>
          </>
        )}
      </section>

      <fieldset disabled={soloLectura} className="rounded-xl border border-borde bg-superficie p-5">
        <AreaTexto
          etiqueta="Notas"
          value={datos.notas}
          onChange={(e) => cambiar({ notas: e.target.value })}
          placeholder="Lo que haya que recordar de este trabajo"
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

/** Desglose de solo lectura: concepto y valor, con el total al pie. */
export function TablaDesglose({ lineas, total }: { lineas: LineaDesglose[]; total: string }) {
  if (!lineas.length) return <p className="text-tinta-suave">Sin desglose por concepto.</p>
  return (
    <table className="w-full max-w-lg text-left">
      <tbody>
        {lineas.map((l) => (
          <tr key={l.categoria} className="border-b border-borde">
            <td className="py-2">{l.categoria_nombre}</td>
            <td className="py-2 text-right tabular-nums">{formatoPesos(l.valor)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <td className="py-2">Total</td>
          <td className="py-2 text-right tabular-nums">{formatoPesos(total)}</td>
        </tr>
      </tfoot>
    </table>
  )
}
