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
import { formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { useCuentas } from '../catalogos/api'
import { useCostos } from '../costos/api'
import { hoyLocal } from '../costos/fechas'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { SelectorProveedor } from '../proveedores/SelectorProveedor'
import { useAnularEgreso, useCategoriasEgreso, useGastosFijos, useGuardarEgreso } from './api'
import { CATEGORIA_PROVEEDORES, NOMBRE_EMPRESA, type DatosEgreso, type Egreso } from './types'

interface Props {
  /** Si viene, se corrige; si no, se registra uno nuevo. */
  egreso?: Egreso
  /** Empresa elegida en la barra superior: se propone al registrar. */
  empresaInicial: CodigoEmpresa | ''
  /** Datos propuestos al registrar (p. ej. el pago de un gasto fijo desde «Gastos fijos»). */
  inicial?: Partial<DatosEgreso>
  /** Nombre del gasto fijo propuesto en `inicial`, para la frase de vista previa. */
  conceptoGastoFijo?: string
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

/**
 * Registrar o corregir un egreso (E10-1): dinero que salió por algo que no es el costo de un trabajo. Si es un pago
 * a un proveedor, avisa cuando ese proveedor tiene costos por pagar, para no registrar dos veces el mismo pago.
 */
export function PanelEgreso({ egreso, empresaInicial, inicial, conceptoGastoFijo, onCerrar, onListo }: Props) {
  const { data: categorias } = useCategoriasEgreso()
  const { data: cuentas } = useCuentas()
  const { data: gastosFijos } = useGastosFijos()
  const guardar = useGuardarEgreso()
  const anular = useAnularEgreso()
  const puedeAnular = usePermiso('egresos.delete_egreso')
  const [datos, setDatos] = useState<DatosEgreso>(() => ({
    empresa: egreso?.empresa ?? empresaInicial,
    fecha: egreso?.fecha ?? hoyLocal(),
    categoria: egreso?.categoria ?? null,
    concepto: egreso?.concepto ?? '',
    valor: egreso?.valor ?? '',
    cuenta: egreso?.cuenta ?? null,
    proveedor: egreso?.proveedor ?? null,
    beneficiario: egreso?.beneficiario ?? '',
    gasto_fijo: egreso?.gasto_fijo ?? null,
    referencia: egreso?.referencia ?? '',
    notas: egreso?.notas ?? '',
    ...(egreso ? {} : inicial),
  }))
  const [proveedorNombre, setProveedorNombre] = useState(egreso?.proveedor_nombre ?? '')
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const [anulando, setAnulando] = useState(false)

  // La categoría guardada puede estar desactivada: se agrega a la lista para no perderla al corregir.
  const opcionesCategoria = [...(categorias ?? [])]
  if (egreso && !opcionesCategoria.some((c) => c.id === egreso.categoria)) {
    opcionesCategoria.push({
      id: egreso.categoria,
      codigo: '',
      nombre: egreso.categoria_nombre,
      descripcion: '',
      es_gasto_fijo: false,
      orden: 0,
      activo: false,
    })
  }
  const categoria = opcionesCategoria.find((c) => c.id === datos.categoria)
  const aProveedor = categoria?.codigo === CATEGORIA_PROVEEDORES || (datos.proveedor !== null && !categoria?.codigo)
  const pendientes = useCostos(
    { proveedor: datos.proveedor ?? '', con_saldo: 'true', activo: 'true', page_size: 1 },
    aProveedor && datos.proveedor !== null,
  )
  const costosPendientes = aProveedor && datos.proveedor !== null ? (pendientes.data?.count ?? 0) : 0
  // Gastos fijos que este egreso puede pagar: activos, de la misma empresa y categoría (E10-2).
  const opcionesGasto = (gastosFijos ?? [])
    .filter((g) => g.empresa === datos.empresa && g.categoria === datos.categoria && (g.activo || g.id === datos.gasto_fijo))
    .map((g) => ({ valor: String(g.id), etiqueta: g.activo ? g.concepto : `${g.concepto} (desactivado)` }))
  if (datos.gasto_fijo !== null && !opcionesGasto.some((o) => o.valor === String(datos.gasto_fijo))) {
    const nombre = egreso?.gasto_fijo === datos.gasto_fijo ? egreso.gasto_fijo_concepto : conceptoGastoFijo
    opcionesGasto.push({ valor: String(datos.gasto_fijo), etiqueta: nombre || 'Gasto fijo' })
  }
  const gastoElegido = opcionesGasto.find((o) => o.valor === String(datos.gasto_fijo))

  function elegirGasto(id: number | null) {
    const g = gastosFijos?.find((x) => x.id === id)
    setDatos((d) => ({ ...d, gasto_fijo: id, valor: d.valor || g?.valor || '' }))
  }
  const pagadoA = aProveedor ? proveedorNombre : datos.beneficiario.trim()
  const listo =
    datos.empresa !== '' &&
    datos.categoria !== null &&
    datos.concepto.trim() !== '' &&
    aCentavos(datos.valor) > 0n &&
    datos.fecha !== '' &&
    (!aProveedor || datos.proveedor !== null)

  const cambiar = <K extends keyof DatosEgreso>(campo: K, valor: DatosEgreso[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }))

  function cambiarCategoria(id: number | null) {
    const nueva = opcionesCategoria.find((c) => c.id === id)
    setDatos((d) => ({
      ...d,
      categoria: id,
      // El proveedor del catálogo solo se usa en «Proveedores sin un trabajo».
      proveedor: nueva?.codigo === CATEGORIA_PROVEEDORES ? d.proveedor : null,
      // El gasto fijo es de una categoría: al cambiarla deja de aplicar.
      gasto_fijo: id === d.categoria ? d.gasto_fijo : null,
    }))
    if (nueva?.codigo !== CATEGORIA_PROVEEDORES) setProveedorNombre('')
  }

  async function enviar() {
    setErrores({ campos: {}, general: null })
    try {
      await guardar.mutateAsync({ id: egreso?.id, datos })
      onListo(
        egreso
          ? 'Listo: el egreso quedó corregido.'
          : `Listo: se registró que salieron ${formatoPesos(datos.valor)} por ${categoria?.nombre.toLowerCase() ?? ''}.`,
      )
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  async function confirmarAnular() {
    if (!egreso) return
    try {
      await anular.mutateAsync(egreso.id)
      onListo(`Se anuló el egreso «${egreso.concepto}». Ya no suma en lo que salió.`)
    } catch (e) {
      setErrores(erroresDeApi(e))
      setAnulando(false)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={egreso ? 'Corregir egreso' : 'Registrar un egreso'}
      subtitulo="Dinero que salió por algo que no es el costo de un trabajo: impuestos, nómina, arriendo, servicios…"
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
        <CampoSelect
          etiqueta="¿De qué empresa salió?"
          obligatorio
          opcionVacia="Elija…"
          opciones={(['ZEO', 'JB'] as const).map((e) => ({ valor: e, etiqueta: NOMBRE_EMPRESA[e] }))}
          value={datos.empresa}
          onChange={(e) =>
            setDatos((d) => ({ ...d, empresa: e.target.value as CodigoEmpresa | '', gasto_fijo: null }))
          }
          error={errores.campos.empresa}
        />
        <CampoSelect
          etiqueta="¿Para qué fue?"
          obligatorio
          opcionVacia="Elija la categoría…"
          opciones={opcionesCategoria.map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={datos.categoria === null ? '' : String(datos.categoria)}
          onChange={(e) => cambiarCategoria(e.target.value ? Number(e.target.value) : null)}
          error={errores.campos.categoria}
          ayuda={categoria?.descripcion || undefined}
        />
        {opcionesGasto.length > 0 && (
          <CampoSelect
            etiqueta="¿Paga un gasto fijo?"
            opcionVacia="No, es un pago suelto"
            opciones={opcionesGasto}
            value={datos.gasto_fijo === null ? '' : String(datos.gasto_fijo)}
            onChange={(e) => elegirGasto(e.target.value ? Number(e.target.value) : null)}
            error={errores.campos.gasto_fijo}
            ayuda="Así se sabe qué gastos fijos del mes ya se pagaron."
          />
        )}
        {aProveedor ? (
          <>
            <SelectorProveedor
              valor={datos.proveedor}
              etiquetaValor={proveedorNombre}
              error={errores.campos.proveedor}
              onCambio={(p) => {
                cambiar('proveedor', p?.id ?? null)
                setProveedorNombre(p?.nombre ?? '')
              }}
            />
            {costosPendientes > 0 && (
              <Aviso tono="alerta">
                {proveedorNombre} tiene {costosPendientes === 1 ? 'un costo' : `${costosPendientes} costos`} de trabajos
                por pagar. Si este pago es por un trabajo, regístrelo en Cartera › Por pagar, no aquí: así no se cuenta
                dos veces.
              </Aviso>
            )}
          </>
        ) : (
          <CampoTexto
            etiqueta="¿A quién se le pagó?"
            placeholder="Ej.: DIAN, arrendador, empresa de energía"
            value={datos.beneficiario}
            onChange={(e) => cambiar('beneficiario', e.target.value)}
            error={errores.campos.beneficiario}
          />
        )}
        <CampoTexto
          etiqueta="¿Qué se pagó?"
          obligatorio
          placeholder="Ej.: arriendo de la oficina de octubre"
          value={datos.concepto}
          onChange={(e) => cambiar('concepto', e.target.value)}
          error={errores.campos.concepto}
        />
        <CampoDinero
          etiqueta="Valor que salió (COP)"
          obligatorio
          valor={datos.valor}
          onCambio={(v) => cambiar('valor', v)}
          error={errores.campos.valor}
        />
        <CampoFecha
          etiqueta="Fecha en que salió el dinero"
          obligatorio
          valor={datos.fecha}
          onCambio={(v) => cambiar('fecha', v)}
          error={errores.campos.fecha}
        />
        <CampoSelect
          etiqueta="¿De qué cuenta salió?"
          opcionVacia="Otro medio (efectivo, tarjeta…)"
          opciones={(cuentas ?? []).map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={datos.cuenta === null ? '' : String(datos.cuenta)}
          onChange={(e) => cambiar('cuenta', e.target.value ? Number(e.target.value) : null)}
          error={errores.campos.cuenta}
        />
        <CampoTexto
          etiqueta="Referencia"
          placeholder="Ej.: número de la transferencia o del recibo"
          value={datos.referencia}
          onChange={(e) => cambiar('referencia', e.target.value)}
          error={errores.campos.referencia}
        />
        <AreaTexto etiqueta="Notas" rows={2} value={datos.notas} onChange={(e) => cambiar('notas', e.target.value)} />

        {listo && datos.empresa !== '' && (
          <p className="rounded-lg bg-fondo p-3" aria-live="polite">
            {egreso ? 'Quedará así: ' : 'Se registrará: '}
            salieron <strong>{formatoPesos(datos.valor)}</strong> de {NOMBRE_EMPRESA[datos.empresa]} por{' '}
            {gastoElegido ? gastoElegido.etiqueta : categoria?.nombre.toLowerCase()}
            {pagadoA ? (
              <>
                {' '}
                (a <strong>{pagadoA}</strong>)
              </>
            ) : null}
            .
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-4">
          <Boton onClick={() => void enviar()} disabled={!listo} cargando={guardar.isPending}>
            {egreso ? 'Guardar cambios' : 'Registrar egreso'}
          </Boton>
          {egreso && puedeAnular && (
            <Boton variante="enlace" className="text-peligro" onClick={() => setAnulando(true)}>
              Anular este egreso
            </Boton>
          )}
        </div>
      </div>
      <Dialogo
        abierto={anulando}
        titulo="¿Anular este egreso?"
        textoConfirmar="Sí, anularlo"
        peligro
        cargando={anular.isPending}
        onCancelar={() => setAnulando(false)}
        onConfirmar={() => void confirmarAnular()}
      >
        Úselo solo si se registró por error. No se borra: queda en el historial como anulado.
      </Dialogo>
    </PanelLateral>
  )
}
