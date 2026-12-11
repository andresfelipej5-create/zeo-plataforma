import { useState } from 'react'
import { ApiError } from '../../api/client'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { PanelLateral } from '../../components/PanelLateral'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { aCentavos, sumarDecimales } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { hoyLocal } from '../costos/fechas'
import { useEmpresa } from '../empresa/EmpresaContext'
import { useProyectos } from '../proyectos/api'
import { useCalcularDocumento, useRegistrarDocumento } from './api'
import { CargaDian } from './CargaDian'
import type { LecturaDian, ProyectoSugerido } from './types'

export interface ProyectoParaFacturar {
  id: number
  nombre: string
  empresa: 'ZEO' | 'JB'
  cliente: number
  valor_neto: string
}

/** Otro trabajo del mismo cliente que cubre la misma factura (D-26), con la parte que le corresponde. */
interface OtroTrabajo extends ProyectoParaFacturar {
  valor: string
}

interface Props {
  /** Proyecto ya elegido (desde su ficha). Si no, se busca en el panel. */
  proyecto?: ProyectoParaFacturar
  /** Factura de la DIAN ya leída (desde «Registrar facturas»): el formulario arranca lleno con ella. */
  lecturaInicial?: LecturaDian
  /** Para escribirla a mano: sin la opción de cargar el archivo de la DIAN. */
  sinDian?: boolean
  /** Texto del encabezado para volver (p. ej. a la lista de facturas cargadas). */
  subtitulo?: string
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

/**
 * Registrar una factura (ZËO) o cuenta de cobro (JB) ya emitida (E5-1): número, fecha y valor antes de IVA. El
 * sistema calcula el IVA, el total, el vencimiento y las retenciones que el cliente suele descontar (RF-04).
 */
export function PanelDocumento({ proyecto: fijo, lecturaInicial, sinDian, subtitulo, onCerrar, onListo }: Props) {
  const [inicial] = useState(() => (lecturaInicial ? desdeDian(lecturaInicial, fijo) : null))
  const [proyecto, setProyecto] = useState<ProyectoParaFacturar | null>(inicial ? inicial.proyecto : (fijo ?? null))
  const [numero, setNumero] = useState(inicial?.numero ?? '')
  const [fecha, setFecha] = useState(inicial?.fecha ?? hoyLocal)
  const [subtotal, setSubtotal] = useState(inicial?.subtotal ?? fijo?.valor_neto ?? '')
  const [plazo, setPlazo] = useState(inicial?.plazo ?? '')
  const [notas, setNotas] = useState(inicial?.notas ?? '')
  const [cubreOtros, setCubreOtros] = useState(false)
  const [otros, setOtros] = useState<OtroTrabajo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [dian, setDian] = useState<LecturaDian | null>(lecturaInicial ?? null)
  const registrar = useRegistrarDocumento()
  // B-2, D-37: una cuenta de cobro con un número que ya existe se registra solo si la persona lo confirma.
  const [repetido, setRepetido] = useState<string | null>(null)
  // Desde la ficha de un trabajo: el .zip debe ser de ese mismo cliente y empresa.
  const otroTrabajo =
    fijo !== undefined &&
    dian !== null &&
    ((dian.plataforma.cliente !== null && dian.plataforma.cliente.id !== fijo.cliente) ||
      (dian.plataforma.empresa !== null && dian.plataforma.empresa !== fijo.empresa))
  const bloqueadoDian = (dian?.bloqueos.length ?? 0) > 0 || otroTrabajo
  const plazoNumero = plazo.trim() === '' ? null : Number(plazo)
  const consolidado = cubreOtros && otros.length > 0
  const otrosCompletos = otros.every((o) => aCentavos(o.valor) > 0n)
  // Con varios trabajos, el valor antes de IVA del documento es la suma (el servidor la vuelve a calcular).
  const totalAntesIva = consolidado ? sumarDecimales([subtotal, ...otros.map((o) => o.valor)]) : subtotal
  const listoParaCalcular = proyecto !== null && fecha !== '' && aCentavos(subtotal) > 0n && otrosCompletos
  const { data: calculo, isError: errorCalculo } = useCalcularDocumento(
    listoParaCalcular
      ? { proyecto: proyecto.id, fecha_emision: fecha, subtotal: totalAntesIva, dias_pago: plazoNumero }
      : null,
  )

  function cambiarProyecto(p: ProyectoParaFacturar | null) {
    setProyecto(p)
    setOtros([])
    if (p && aCentavos(subtotal) === 0n) setSubtotal(p.valor_neto)
  }
  /** Llena el formulario con lo que trae el XML de la DIAN y elige el trabajo que coincide (si no venía fijo). */
  function usarDian(lectura: LecturaDian) {
    const datos = desdeDian(lectura, fijo)
    setDian(lectura)
    setError(null)
    setNumero(datos.numero)
    setFecha(datos.fecha)
    setSubtotal(datos.subtotal)
    setPlazo(datos.plazo)
    if (datos.notas) setNotas(datos.notas)
    if (!fijo && lectura.plataforma.empresa && lectura.plataforma.cliente) {
      setOtros([])
      setCubreOtros(false)
      setProyecto(datos.proyecto)
    }
  }

  function quitarDian() {
    setDian(null)
  }

  const esFactura = (calculo?.tipo ?? (proyecto?.empresa === 'JB' ? 'CUENTA_COBRO' : 'FACTURA')) === 'FACTURA'

  async function enviar(confirmarRepetido = false) {
    if (!proyecto) return
    setError(null)
    setRepetido(null)
    try {
      const doc = await registrar.mutateAsync({
        proyecto: proyecto.id,
        numero,
        fecha_emision: fecha,
        ...(consolidado
          ? {
              reparto: [
                { proyecto: proyecto.id, valor: subtotal },
                ...otros.map((o) => ({ proyecto: o.id, valor: o.valor })),
              ],
            }
          : { subtotal }),
        dias_pago: plazoNumero,
        notas,
        ...(confirmarRepetido ? { confirmar_numero_repetido: true } : {}),
        ...(dian
          ? {
              cufe: dian.factura.cufe,
              iva_dian: dian.factura.iva,
              ...(dian.factura.total ? { total_dian: dian.factura.total } : {}),
            }
          : {}),
      })
      onListo(`Listo: se registró ${doc.numero} por ${formatoPesos(doc.total)}. Vence el ${formatoFecha(doc.fecha_vencimiento)}.`)
    } catch (e) {
      if (e instanceof ApiError && esNumeroRepetido(e.datos)) setRepetido(e.message)
      else setError(erroresDeApi(e).general)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={esFactura ? 'Registrar una factura' : 'Registrar una cuenta de cobro'}
      subtitulo={
        subtitulo ?? 'La factura se hace en la DIAN (o la cuenta de cobro aparte). Aquí se anota para saber cuánto le deben.'
      }
      onCerrar={onCerrar}
    >
      <div className="space-y-4">
        {error && <Aviso tono="peligro">{error}</Aviso>}
        {fijo?.empresa !== 'JB' && !sinDian && <CargaDian lectura={dian} onLeida={usarDian} onQuitar={quitarDian} />}
        {otroTrabajo && (
          <Aviso tono="peligro">
            Esta factura de la DIAN es de {dian?.plataforma.cliente?.nombre ?? 'otro cliente'}, no de este trabajo. Revise el
            archivo.
          </Aviso>
        )}
        {fijo ? (
          <p>
            Trabajo: <strong>{fijo.nombre}</strong>
          </p>
        ) : dian?.plataforma.empresa && dian.plataforma.cliente && dian.plataforma.proyectos.length > 0 ? (
          <CampoSelect
            etiqueta={`Trabajo de ${dian.plataforma.cliente.nombre} que cubre esta factura`}
            obligatorio
            opcionVacia="Elija el trabajo…"
            ayuda="Primero salen los trabajos a los que les falta por facturar justo el valor de la factura."
            opciones={dian.plataforma.proyectos.map((p) => ({
              valor: String(p.id),
              etiqueta: `${p.nombre} · falta por facturar ${formatoPesos(p.por_facturar)}${p.coincide ? ' (coincide)' : ''}`,
            }))}
            value={proyecto ? String(proyecto.id) : ''}
            onChange={(e) => {
              const elegido = dian.plataforma.proyectos.find((p) => String(p.id) === e.target.value)
              setOtros([])
              setProyecto(
                elegido && dian.plataforma.empresa && dian.plataforma.cliente
                  ? aProyecto(elegido, dian.plataforma.empresa, dian.plataforma.cliente.id)
                  : null,
              )
            }}
          />
        ) : (
          <SelectorProyecto valor={proyecto} onCambio={cambiarProyecto} />
        )}
        <CampoTexto
          etiqueta={esFactura ? 'Número de la factura' : 'Número de la cuenta de cobro'}
          obligatorio
          placeholder={esFactura ? 'Ej.: ZEO124 o solo 124' : 'Ej.: 5'}
          ayuda="Puede escribir solo el número: el sistema le pone el prefijo."
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
        />
        <CampoFecha etiqueta="Fecha de emisión (radicado)" obligatorio valor={fecha} onCambio={setFecha} />
        <CampoDinero
          etiqueta={consolidado ? 'Valor antes de IVA de este trabajo' : 'Valor antes de IVA'}
          obligatorio
          valor={subtotal}
          onCambio={setSubtotal}
        />
        {proyecto && (
          <div className="space-y-3 rounded-lg border border-borde p-3">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={cubreOtros}
                onChange={(e) => {
                  setCubreOtros(e.target.checked)
                  if (!e.target.checked) setOtros([])
                }}
              />
              <span>
                Esta factura cubre también otros trabajos de este cliente
                <span className="block text-sm text-tinta-suave">
                  Por ejemplo, una factura del mes con varios trabajos. Ponga cuánto le corresponde a cada uno.
                </span>
              </span>
            </label>
            {cubreOtros && (
              <>
                <ul className="space-y-3" aria-label="Otros trabajos de la factura">
                  {otros.map((o, i) => (
                    <li key={o.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-sm">{o.nombre}</strong>
                        <Boton
                          variante="secundario"
                          aria-label={`Quitar ${o.nombre}`}
                          onClick={() => setOtros(otros.filter((x) => x.id !== o.id))}
                        >
                          Quitar
                        </Boton>
                      </div>
                      <CampoDinero
                        etiqueta={`Valor antes de IVA de ${o.nombre}`}
                        obligatorio
                        valor={o.valor}
                        onCambio={(v) => setOtros(otros.map((x, j) => (j === i ? { ...x, valor: v } : x)))}
                      />
                    </li>
                  ))}
                </ul>
                <SelectorProyecto
                  etiqueta="Agregar otro trabajo"
                  valor={null}
                  cliente={proyecto.cliente}
                  empresa={proyecto.empresa}
                  excluir={[proyecto.id, ...otros.map((o) => o.id)]}
                  onCambio={(p) => p && setOtros([...otros, { ...p, valor: p.valor_neto }])}
                />
                {consolidado && (
                  <p className="text-sm">
                    Valor antes de IVA de toda la factura: <strong>{formatoPesos(totalAntesIva)}</strong>
                  </p>
                )}
              </>
            )}
          </div>
        )}
        <CampoTexto
          etiqueta="Días para pagar"
          type="number"
          min={0}
          max={365}
          placeholder="Los del cliente"
          ayuda="Déjelo vacío para usar el plazo del cliente."
          value={plazo}
          onChange={(e) => setPlazo(e.target.value)}
        />
        <CampoTexto etiqueta="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} />

        {errorCalculo && <Aviso tono="alerta">No se pudo calcular el IVA. Revise los datos.</Aviso>}
        {calculo && listoParaCalcular && (
          <div className="space-y-1 rounded-lg bg-fondo p-4" aria-live="polite">
            <p className="font-medium">{calculo.tipo_nombre}</p>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
              <dt>Antes de IVA</dt>
              <dd className="text-right">{formatoPesos(totalAntesIva)}</dd>
              <dt>IVA</dt>
              <dd className="text-right">{aCentavos(calculo.valor_iva) > 0n ? formatoPesos(calculo.valor_iva) : 'No aplica'}</dd>
              <dt className="font-semibold">Total a cobrar</dt>
              <dd className="text-right font-semibold">{formatoPesos(calculo.total)}</dd>
            </dl>
            <p className="text-sm text-tinta-suave">
              Vence el {formatoFecha(calculo.fecha_vencimiento)} ({calculo.dias_pago} días
              {calculo.plazo_por_defecto ? ', plazo por defecto: el cliente no tiene uno guardado' : ''}).
            </p>
            <p className="text-sm text-tinta-suave">
              Al pagar, el cliente suele descontar retención en la fuente de {formatoPesos(calculo.rte_fte_esperada)} y de ICA
              de {formatoPesos(calculo.rte_ica_esperada)}. Es una sugerencia: se confirma al registrar el pago.
            </p>
          </div>
        )}
        <Boton
          onClick={() => void enviar()}
          disabled={!listoParaCalcular || numero.trim() === '' || bloqueadoDian}
          cargando={registrar.isPending}
        >
          Registrar
        </Boton>
      </div>
      <Dialogo
        abierto={repetido !== null}
        titulo={`¿Registrar la cuenta de cobro ${numero.trim()} con un número repetido?`}
        textoConfirmar="Sí, registrarla así"
        textoCancelar="No, cambiar el número"
        cargando={registrar.isPending}
        onCancelar={() => setRepetido(null)}
        onConfirmar={() => void enviar(true)}
      >
        <p>{repetido}</p>
        <p className="mt-2">
          En las cuentas de cobro viejas pasaba (CC001 para varios clientes). Si es una nueva, mejor cámbiele el número.
        </p>
      </Dialogo>
    </PanelLateral>
  )
}

/** La API avisa con `codigo: "numero_repetido"` que una cuenta de cobro repite número y se puede confirmar (B-2). */
function esNumeroRepetido(datos: unknown): boolean {
  return typeof datos === 'object' && datos !== null && 'codigo' in datos && datos.codigo === 'numero_repetido'
}

function aProyecto(p: ProyectoSugerido, empresa: 'ZEO' | 'JB', cliente: number): ProyectoParaFacturar {
  return { id: p.id, nombre: p.nombre, empresa, cliente, valor_neto: p.valor_neto }
}

/** Lo que el XML de la DIAN llena en el formulario, con el trabajo que coincide (si no venía uno fijo). */
function desdeDian(lectura: LecturaDian, fijo?: ProyectoParaFacturar) {
  const f = lectura.factura
  const { plataforma } = lectura
  let proyecto: ProyectoParaFacturar | null = fijo ?? null
  if (!fijo && plataforma.empresa && plataforma.cliente) {
    const sugerido =
      plataforma.proyectos.find((p) => p.coincide) ?? (plataforma.proyectos.length === 1 ? plataforma.proyectos[0] : null)
    proyecto = sugerido ? aProyecto(sugerido, plataforma.empresa, plataforma.cliente.id) : null
  }
  return {
    numero: plataforma.numero || f.numero,
    fecha: f.fecha_emision,
    subtotal: f.subtotal,
    plazo: f.dias_pago !== null ? String(f.dias_pago) : '',
    notas: f.notas.join(' · ').slice(0, 500),
    proyecto,
  }
}

function SelectorProyecto({
  valor,
  onCambio,
  etiqueta = 'Trabajo (proyecto)',
  cliente,
  empresa: empresaFija,
  excluir = [],
}: {
  valor: ProyectoParaFacturar | null
  onCambio: (p: ProyectoParaFacturar | null) => void
  etiqueta?: string
  /** Para agregar trabajos a una factura consolidada: solo del mismo cliente y empresa, sin cancelados. */
  cliente?: number
  empresa?: 'ZEO' | 'JB'
  excluir?: number[]
}) {
  const { empresa } = useEmpresa()
  const [texto, setTexto] = useState('')
  const q = useDebounce(texto.trim())
  const { data, isFetching } = useProyectos({
    q,
    empresa: empresaFija ?? (empresa === 'AMBAS' ? undefined : empresa),
    cliente: cliente ?? '',
  })
  const lista = (data?.results ?? []).filter((p) => !excluir.includes(p.id) && (!cliente || p.estado !== 'CANCELADO'))
  return (
    <SelectorBuscable
      etiqueta={etiqueta}
      obligatorio={cliente === undefined}
      placeholder="Cliente, referencia o mes…"
      opciones={lista.map((p) => ({
        valor: p.id,
        etiqueta: [p.cliente_nombre, p.referencia].filter(Boolean).join(' · '),
        detalle: `${p.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB'} · ${formatoPesos(p.valor_neto)}`,
      }))}
      valor={valor?.id ?? null}
      etiquetaValor={valor?.nombre}
      cargando={isFetching}
      onBuscar={setTexto}
      onCambio={(v) => {
        const p = lista.find((x) => x.id === v)
        onCambio(
          p
            ? {
                id: p.id,
                nombre: [p.cliente_nombre, p.referencia].filter(Boolean).join(' · '),
                empresa: p.empresa_codigo,
                cliente: p.cliente,
                valor_neto: p.valor_neto,
              }
            : null,
        )
      }}
    />
  )
}
