import { useState } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos } from '../../lib/dinero'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useCategorias } from '../catalogos/api'
import { useEmpresas } from '../empresa/api'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { sumarDias } from '../inicio/mensajes'
import { SelectorProveedor } from '../proveedores/SelectorProveedor'
import { useAnularCosto, useGuardarCosto } from './api'
import { nombreCosto, type Costo, type DatosCosto } from './types'

interface Props {
  proyecto: { id: number; nombre: string; fecha: string; empresa: CodigoEmpresa }
  /** Si viene, se edita; si no, se registra uno nuevo. */
  costo?: Costo
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

const NOMBRE_EMPRESA = { ZEO: 'ZËO', JB: 'JB' } as const

/** Registrar o corregir lo que se le debe a un proveedor por este trabajo. */
export function PanelCosto({ proyecto, costo, onCerrar, onListo }: Props) {
  const { data: categorias } = useCategorias()
  const { data: empresas } = useEmpresas()
  // La empresa que paga (B-5): casi siempre la del trabajo; a veces la otra le paga al proveedor.
  const [paga, setPaga] = useState<CodigoEmpresa>(costo?.empresa_codigo ?? proyecto.empresa)
  const guardar = useGuardarCosto()
  const anular = useAnularCosto()
  const puedeAnular = usePermiso('costos.delete_costoproyecto')
  const [datos, setDatos] = useState<DatosCosto>(() => ({
    proyecto: proyecto.id,
    proveedor: costo?.proveedor ?? null,
    categoria: costo?.categoria ?? null,
    descripcion: costo?.descripcion ?? '',
    valor: costo?.valor ?? '',
    fecha: costo?.fecha ?? proyecto.fecha,
    numero_documento: costo?.numero_documento ?? '',
    notas: costo?.notas ?? '',
  }))
  const [proveedorNombre, setProveedorNombre] = useState(costo?.proveedor_nombre ?? '')
  // Días de crédito del proveedor elegido: para decir cuándo vence (vista previa; el servidor manda).
  const [diasCredito, setDiasCredito] = useState<number | null | undefined>(undefined)
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const [anulando, setAnulando] = useState(false)
  const tienePagos = costo ? aCentavos(costo.pagado) > 0n : false
  const concepto = categorias?.find((c) => c.id === datos.categoria)?.nombre ?? ''
  const listo = datos.proveedor !== null && datos.categoria !== null && aCentavos(datos.valor) > 0n && datos.fecha

  const vence = diasCredito !== undefined ? (diasCredito === null ? null : sumarDias(datos.fecha, diasCredito)) : undefined
  const fraseVence =
    vence === undefined
      ? costo?.vencimiento
        ? ` Vence el ${formatoFecha(costo.vencimiento)}.`
        : ''
      : vence
        ? ` Vence el ${formatoFecha(vence)} (${diasCredito} días de crédito).`
        : ' Este proveedor no tiene días de crédito: quedará «sin fecha de pago».'

  const cambiar = <K extends keyof DatosCosto>(campo: K, valor: DatosCosto[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }))

  async function enviar() {
    setErrores({ campos: {}, general: null })
    try {
      const empresa = empresas?.find((e) => e.codigo === paga)?.id
      await guardar.mutateAsync({ id: costo?.id, datos: empresa ? { ...datos, empresa } : datos })
      onListo(
        costo
          ? 'Listo: el costo quedó corregido.'
          : `Listo: se registró que le debes ${formatoPesos(datos.valor)} a ${proveedorNombre} por ${concepto.toLowerCase()}.`,
      )
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  async function confirmarAnular() {
    if (!costo) return
    try {
      await anular.mutateAsync(costo.id)
      onListo(`Se anuló el costo de ${costo.proveedor_nombre} (${nombreCosto(costo)}). Ya no aparece en lo que se debe.`)
    } catch (e) {
      setErrores(erroresDeApi(e))
      setAnulando(false)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={costo ? 'Corregir costo' : 'Agregar un costo'}
      subtitulo={`Lo que se le debe a un proveedor por ${proyecto.nombre}.`}
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
        {tienePagos && (
          <Aviso tono="neutro">
            A este costo ya se le pagaron {formatoPesos(costo!.pagado)}: el proveedor no se cambia y el valor no puede
            ser menor que eso.
          </Aviso>
        )}
        <SelectorProveedor
          valor={datos.proveedor}
          etiquetaValor={proveedorNombre}
          disabled={tienePagos}
          error={errores.campos.proveedor}
          onCambio={(p) => {
            cambiar('proveedor', p?.id ?? null)
            setProveedorNombre(p?.nombre ?? '')
            setDiasCredito(p ? p.dias_credito : undefined)
          }}
        />
        <CampoSelect
          etiqueta="¿Por qué concepto?"
          obligatorio
          opcionVacia="Elige…"
          opciones={(categorias ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={datos.categoria === null ? '' : String(datos.categoria)}
          onChange={(e) => cambiar('categoria', e.target.value ? Number(e.target.value) : null)}
          error={errores.campos.categoria}
        />
        <CampoTexto
          etiqueta="Detalle"
          placeholder="Ej.: asistente de luces, camioneta"
          value={datos.descripcion}
          onChange={(e) => cambiar('descripcion', e.target.value)}
          error={errores.campos.descripcion}
        />
        <CampoDinero
          etiqueta="Valor que se le debe (COP)"
          obligatorio
          valor={datos.valor}
          onCambio={(v) => cambiar('valor', v)}
          error={errores.campos.valor}
          ayuda="Lo que cobra el proveedor por este trabajo."
        />
        <CampoFecha
          etiqueta="Fecha del servicio"
          obligatorio
          valor={datos.fecha}
          onCambio={(v) => cambiar('fecha', v)}
          error={errores.campos.fecha}
          ayuda="Desde esta fecha se cuentan los días de crédito."
        />
        <CampoTexto
          etiqueta="N.º de la cuenta de cobro o factura del proveedor"
          value={datos.numero_documento}
          onChange={(e) => cambiar('numero_documento', e.target.value)}
          error={errores.campos.numero_documento}
        />
        {(empresas?.length ?? 0) > 1 && (
          <CampoSelect
            etiqueta="¿Qué empresa lo paga?"
            opciones={(empresas ?? []).map((e) => ({
              valor: e.codigo,
              etiqueta: e.codigo === proyecto.empresa ? `${NOMBRE_EMPRESA[e.codigo]} (la del trabajo)` : NOMBRE_EMPRESA[e.codigo],
            }))}
            value={paga}
            onChange={(e) => setPaga(e.target.value as CodigoEmpresa)}
            disabled={tienePagos}
            nota={
              paga !== proyecto.empresa
                ? `Lo paga ${NOMBRE_EMPRESA[paga]} aunque el trabajo es de ${NOMBRE_EMPRESA[proyecto.empresa]}.`
                : undefined
            }
            ayuda="Casi siempre paga la empresa del trabajo. Cámbiala solo si la otra empresa le paga a este proveedor."
          />
        )}
        <AreaTexto etiqueta="Notas" rows={2} value={datos.notas} onChange={(e) => cambiar('notas', e.target.value)} />

        {listo && (
          <p className="rounded-lg bg-fondo p-3" aria-live="polite">
            {costo ? 'Quedará así: ' : 'Se registrará: '}
            le debes <strong>{formatoPesos(datos.valor)}</strong> a <strong>{proveedorNombre}</strong> por{' '}
            {concepto.toLowerCase()}
            {paga !== proyecto.empresa ? ` (lo paga ${NOMBRE_EMPRESA[paga]})` : ''}.{fraseVence}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-4">
          <Boton onClick={() => void enviar()} disabled={!listo} cargando={guardar.isPending}>
            {costo ? 'Guardar cambios' : 'Registrar costo'}
          </Boton>
          {costo && puedeAnular && (
            <Boton variante="enlace" className="text-peligro" onClick={() => setAnulando(true)}>
              Anular este costo
            </Boton>
          )}
        </div>
      </div>
      <Dialogo
        abierto={anulando}
        titulo="¿Anular este costo?"
        textoConfirmar="Sí, anularlo"
        peligro
        cargando={anular.isPending}
        onCancelar={() => setAnulando(false)}
        onConfirmar={() => void confirmarAnular()}
      >
        {tienePagos
          ? 'Este costo ya tiene pagos: primero hay que anular el pago en «Costos y pagos».'
          : 'Úsalo solo si se registró por error. No se borra: queda en el historial como anulado.'}
      </Dialogo>
    </PanelLateral>
  )
}
