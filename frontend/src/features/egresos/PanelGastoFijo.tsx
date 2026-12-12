import { useState } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoSelect } from '../../components/CampoSelect'
import { AreaTexto, CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { PanelLateral } from '../../components/PanelLateral'
import { aCentavos } from '../../lib/dinero'
import { formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useCategoriasEgreso, useGuardarGastoFijo, usePlanearMes } from './api'
import { NOMBRE_EMPRESA, nombreMes, type DatosGastoFijo, type GastoFijo } from './types'

interface Props {
  /** Si viene, se corrige; si no, se crea uno nuevo. */
  gasto?: GastoFijo
  /** Mes que se está mirando ('AAAA-MM'): el gasto nuevo entra a su plan y aquí se ajusta lo planeado. */
  mes: string
  /** Lo planeado del gasto en `mes` (null = no está en el plan de ese mes). */
  planeadoMes?: string | null
  empresaInicial: CodigoEmpresa | ''
  onCerrar: () => void
  onListo: (mensaje: string) => void
}

/** Crear o corregir un gasto fijo (E10-2) y ajustar lo planeado del mes que se está mirando. */
export function PanelGastoFijo({ gasto, mes, planeadoMes = null, empresaInicial, onCerrar, onListo }: Props) {
  const { data: categorias } = useCategoriasEgreso()
  const guardar = useGuardarGastoFijo()
  const planear = usePlanearMes()
  const [datos, setDatos] = useState<DatosGastoFijo>(() => ({
    empresa: gasto?.empresa ?? empresaInicial,
    categoria: gasto?.categoria ?? null,
    concepto: gasto?.concepto ?? '',
    valor: gasto?.valor ?? '',
    dia_pago: gasto?.dia_pago ?? null,
    notas: gasto?.notas ?? '',
  }))
  const [planeado, setPlaneado] = useState(planeadoMes ?? '')
  const [errores, setErrores] = useState<ErroresFormulario>({ campos: {}, general: null })
  const [desactivando, setDesactivando] = useState(false)
  const nombre = nombreMes(mes)
  // Las categorías de gasto fijo primero: son las más probables.
  const opciones = [...(categorias ?? [])].sort((a, b) => Number(b.es_gasto_fijo) - Number(a.es_gasto_fijo))
  if (gasto && !opciones.some((c) => c.id === gasto.categoria)) {
    opciones.push({ id: gasto.categoria, codigo: '', nombre: gasto.categoria_nombre, descripcion: '', es_gasto_fijo: true, orden: 0, activo: false })
  }
  const listo =
    datos.empresa !== '' && datos.categoria !== null && datos.concepto.trim() !== '' && datos.valor !== '' && aCentavos(datos.valor) >= 0n
  const cambiaPlan = gasto && planeado !== '' && planeado !== (planeadoMes ?? '')

  const cambiar = <K extends keyof DatosGastoFijo>(campo: K, valor: DatosGastoFijo[K]) =>
    setDatos((d) => ({ ...d, [campo]: valor }))

  async function enviar() {
    setErrores({ campos: {}, general: null })
    try {
      const guardado = await guardar.mutateAsync({ id: gasto?.id, datos: { ...datos, concepto: datos.concepto.trim() } })
      if (!gasto) {
        // Uno nuevo entra al plan del mes que se está mirando, con su valor mensual.
        await planear.mutateAsync({ id: guardado.id, periodo: mes, valor: guardado.valor })
      } else if (cambiaPlan) {
        await planear.mutateAsync({ id: gasto.id, periodo: mes, valor: planeado })
      }
      onListo(
        gasto
          ? `Listo: «${guardado.concepto}» quedó corregido.`
          : `Listo: «${guardado.concepto}» quedó como gasto fijo de ${formatoPesos(guardado.valor)} al mes y ya está en el plan de ${nombre}.`,
      )
    } catch (e) {
      setErrores(erroresDeApi(e))
    }
  }

  async function cambiarActivo(activo: boolean) {
    if (!gasto) return
    try {
      await guardar.mutateAsync({ id: gasto.id, datos: { activo } })
      onListo(
        activo
          ? `Listo: «${gasto.concepto}» volvió a los gastos fijos.`
          : `Listo: «${gasto.concepto}» ya no se planea en los meses nuevos. Lo ya registrado se conserva.`,
      )
    } catch (e) {
      setErrores(erroresDeApi(e))
      setDesactivando(false)
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={gasto ? 'Corregir gasto fijo' : 'Agregar un gasto fijo'}
      subtitulo="Un gasto que se paga todos los meses: arriendo, internet, energía, contadora…"
      onCerrar={onCerrar}
    >
      <div className="space-y-5">
        {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
        {gasto && !gasto.activo && (
          <Aviso tono="neutro">Este gasto fijo está desactivado: no se planea en los meses nuevos.</Aviso>
        )}
        <CampoTexto
          etiqueta="Nombre del gasto"
          obligatorio
          placeholder="Ej.: arriendo de la oficina, internet de la sede 2"
          value={datos.concepto}
          onChange={(e) => cambiar('concepto', e.target.value)}
          error={errores.campos.concepto}
        />
        <CampoSelect
          etiqueta="¿De qué empresa sale?"
          obligatorio
          opcionVacia="Elige…"
          opciones={(['ZEO', 'JB'] as const).map((e) => ({ valor: e, etiqueta: NOMBRE_EMPRESA[e] }))}
          value={datos.empresa}
          onChange={(e) => cambiar('empresa', e.target.value as CodigoEmpresa | '')}
          error={errores.campos.empresa}
        />
        <CampoSelect
          etiqueta="Categoría"
          obligatorio
          opcionVacia="Elige la categoría…"
          opciones={opciones.map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={datos.categoria === null ? '' : String(datos.categoria)}
          onChange={(e) => cambiar('categoria', e.target.value ? Number(e.target.value) : null)}
          error={errores.campos.categoria}
        />
        <CampoDinero
          etiqueta="Valor de cada mes (COP)"
          obligatorio
          valor={datos.valor}
          onCambio={(v) => cambiar('valor', v)}
          error={errores.campos.valor}
          ayuda="Lo que se espera pagar cada mes. Se copia al plan de los meses que se preparen."
        />
        <CampoTexto
          etiqueta="Día del mes en que se paga"
          type="number"
          min={1}
          max={31}
          inputMode="numeric"
          placeholder="Ej.: 5"
          value={datos.dia_pago === null ? '' : String(datos.dia_pago)}
          onChange={(e) => cambiar('dia_pago', e.target.value ? Number(e.target.value) : null)}
          error={errores.campos.dia_pago}
          ayuda="Opcional. Si pasa ese día y no se ha pagado, se marca como atrasado."
        />
        {gasto && (
          <CampoDinero
            etiqueta={`Planeado para ${nombre} (COP)`}
            valor={planeado}
            onCambio={setPlaneado}
            nota={planeadoMes === null ? `Todavía no está en el plan de ${nombre}. Si escribes un valor, se agrega.` : undefined}
            ayuda={
              planeadoMes === null
                ? undefined
                : 'Cámbialo solo si este mes llega distinto (p. ej. un recibo más alto). Los otros meses no cambian.'
            }
          />
        )}
        <AreaTexto etiqueta="Notas" rows={2} value={datos.notas} onChange={(e) => cambiar('notas', e.target.value)} />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borde pt-4">
          <Boton onClick={() => void enviar()} disabled={!listo} cargando={guardar.isPending || planear.isPending}>
            {gasto ? 'Guardar cambios' : 'Agregar gasto fijo'}
          </Boton>
          {gasto &&
            (gasto.activo ? (
              <Boton variante="enlace" className="text-peligro" onClick={() => setDesactivando(true)}>
                Ya no se paga
              </Boton>
            ) : (
              <Boton variante="enlace" onClick={() => void cambiarActivo(true)}>
                Volver a activarlo
              </Boton>
            ))}
        </div>
      </div>
      <Dialogo
        abierto={desactivando}
        titulo="¿Este gasto ya no se paga?"
        textoConfirmar="Sí, desactivarlo"
        peligro
        cargando={guardar.isPending}
        onCancelar={() => setDesactivando(false)}
        onConfirmar={() => void cambiarActivo(false)}
      >
        Deja de aparecer en los meses nuevos. No se borra: sus pagos y los planes de meses anteriores se conservan.
      </Dialogo>
    </PanelLateral>
  )
}
