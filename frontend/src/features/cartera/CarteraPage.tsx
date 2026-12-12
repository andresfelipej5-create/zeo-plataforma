import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { BarraFiltros as Barra } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Icono } from '../../components/Icono'
import { notificar } from '../../components/notificar'
import { Pestanas } from '../../components/Pestanas'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { ConsolidadoProveedor } from '../costos/ConsolidadoProveedor'
import { hoyLocal } from '../costos/fechas'
import { PagosHechos } from '../costos/PagosHechos'
import { conFiltros, filtrosActivos, leerFiltros, PERIODOS, type FiltrosCartera, type Periodo } from './filtros'
import { HistorialRecaudos } from './HistorialRecaudos'
import { ESTADOS, type Lado } from './types'
import { VistaLado } from './VistaLado'
import { VistaResumen } from './VistaResumen'

type Vista = 'resumen' | 'cobrar' | 'pagar' | 'historial'
type Historial = 'recibidos' | 'hechos' | 'consolidado'

const VISTAS: { valor: Vista; etiqueta: string; permiso: string }[] = [
  { valor: 'resumen', etiqueta: 'Resumen', permiso: '' },
  { valor: 'cobrar', etiqueta: 'Por cobrar', permiso: 'recaudos.view_recaudo' },
  { valor: 'pagar', etiqueta: 'Por pagar', permiso: 'costos.view_costoproyecto' },
  { valor: 'historial', etiqueta: 'Pagos hechos y recibidos', permiso: '' },
]

const HISTORIALES: { valor: Historial; etiqueta: string }[] = [
  { valor: 'recibidos', etiqueta: 'Pagos de clientes' },
  { valor: 'hechos', etiqueta: 'Pagos a proveedores' },
  { valor: 'consolidado', etiqueta: 'Consolidado de un proveedor' },
]

const RANGOS = [
  { valor: 'AL_DIA', etiqueta: 'Al día (sin atraso)' },
  { valor: '1_30', etiqueta: '1 a 30 días' },
  { valor: '31_60', etiqueta: '31 a 60 días' },
  { valor: '61_90', etiqueta: '61 a 90 días' },
  { valor: 'MAS_90', etiqueta: 'Más de 90 días' },
]

/**
 * Cartera (E6-5, T-40): el centro de control de lo que le deben a la empresa y lo que la empresa debe.
 * Resumen consolidado, cada lado con sus gráficos y su lista, e historial de pagos. Los filtros viven en la URL y
 * mueven a la vez tarjetas, gráficos y tablas.
 */
export function CarteraPage() {
  const [parametros, setParametros] = useSearchParams()
  const [hoy] = useState(hoyLocal)
  const vista = (VISTAS.find((v) => v.valor === parametros.get('vista'))?.valor ?? 'resumen') as Vista
  const historial = (HISTORIALES.find((h) => h.valor === parametros.get('historial'))?.valor ??
    'recibidos') as Historial
  const filtros = leerFiltros(parametros, hoy)
  const avisar = (mensaje: string) => notificar(mensaje)
  const puedeCobrar = usePermiso('recaudos.view_recaudo')
  const puedePagar = usePermiso('costos.view_costoproyecto')

  function cambiar(cambios: Record<string, string | number | null>) {
    setParametros((p) => conFiltros(p, cambios))
  }

  function irA(v: Vista) {
    // El tercero elegido es de un lado: al cambiar de vista se suelta.
    setParametros((p) => conFiltros(p, { vista: v === 'resumen' ? null : v, tercero: null, tercero_nombre: null }))
  }

  function irLado(lado: Lado, extra: Record<string, string | number | null>) {
    setParametros((p) =>
      conFiltros(p, {
        vista: lado === 'COBRAR' ? 'cobrar' : 'pagar',
        tercero: null,
        tercero_nombre: null,
        estado: null,
        rango: null,
        ...extra,
      }),
    )
  }

  const visibles = VISTAS.filter((v) => !v.permiso || (v.permiso.startsWith('recaudos') ? puedeCobrar : puedePagar))

  return (
    <>
      <EncabezadoPagina
        titulo="Cartera"
        descripcion="Lo que le deben a la empresa, lo que la empresa debe, qué está vencido y lo que viene."
      />
      <Pestanas
        etiqueta="Qué ver"
        className="mb-6"
        opciones={visibles.map((v) => ({ valor: v.valor, etiqueta: v.etiqueta }))}
        valor={vista}
        onCambio={irA}
      />

      {vista !== 'historial' && <BarraFiltros filtros={filtros} vista={vista} cambiar={cambiar} />}

      {vista === 'resumen' &&
        (puedeCobrar && puedePagar ? (
          <VistaResumen filtros={filtros} ir={irLado} />
        ) : (
          <Aviso tono="neutro">El resumen necesita permiso para ver lo que se cobra y lo que se paga.</Aviso>
        ))}
      {vista === 'cobrar' && (
        <VistaLado key="COBRAR" lado="COBRAR" filtros={filtros} cambiar={cambiar} onListo={avisar} />
      )}
      {vista === 'pagar' && <VistaLado key="PAGAR" lado="PAGAR" filtros={filtros} cambiar={cambiar} onListo={avisar} />}
      {vista === 'historial' && (
        <div className="space-y-4">
          <Pestanas
            variante="filtro"
            etiqueta="Qué historial"
            opciones={HISTORIALES.filter((h) => (h.valor === 'recibidos' ? puedeCobrar : puedePagar))}
            valor={historial}
            onCambio={(h) => setParametros((p) => conFiltros(p, { historial: h === 'recibidos' ? null : h }))}
          />
          {historial === 'recibidos' && puedeCobrar && <HistorialRecaudos onListo={avisar} />}
          {historial === 'hechos' && puedePagar && <PagosHechos onListo={avisar} />}
          {historial === 'consolidado' && puedePagar && <ConsolidadoProveedor />}
        </div>
      )}
    </>
  )
}

/** Filtros combinables en una sola fila; los que vienen de tocar un gráfico aparecen como etiquetas que se quitan. */
function BarraFiltros({
  filtros: f,
  vista,
  cambiar,
}: {
  filtros: FiltrosCartera
  vista: Vista
  cambiar: (c: Record<string, string | number | null>) => void
}) {
  const [texto, setTexto] = useState(f.q)
  const buscado = useDebounce(texto.trim(), 400)
  // La búsqueda se aplica sola mientras se escribe, como en el resto de módulos (sin Enter ni salir del campo).
  useEffect(() => {
    if (buscado !== f.q) cambiar({ q: buscado || null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia lo escrito
  }, [buscado])
  const activos = filtrosActivos(f)
  const etiquetas: { clave: string; texto: string; quitar: Record<string, null> }[] = []
  if (f.tercero)
    etiquetas.push({
      clave: 't',
      texto: f.terceroNombre || 'Tercero elegido',
      quitar: { tercero: null, tercero_nombre: null },
    })
  if (f.proyecto) etiquetas.push({ clave: 'p', texto: 'Un proyecto', quitar: { proyecto: null } })

  const pie = (
    <>
      {f.periodo === 'personalizado' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
          <CampoFecha etiqueta="Desde" valor={f.desde} onCambio={(v) => cambiar({ desde: v || null })} />
          <CampoFecha etiqueta="Hasta" valor={f.hasta} onCambio={(v) => cambiar({ hasta: v || null })} />
        </div>
      )}
      {etiquetas.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {etiquetas.map((e) => (
            <button
              key={e.clave}
              type="button"
              onClick={() => cambiar(e.quitar)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-acento-suave pr-2 pl-3 text-sm font-medium text-acento transition-colors hover:bg-acento/15"
              aria-label={`Quitar filtro: ${e.texto}`}
            >
              {e.texto} <Icono nombre="cerrar" className="size-3.5" />
            </button>
          ))}
        </div>
      )}
    </>
  )

  return (
    <Barra
      activos={activos}
      pie={pie}
      className={`grid gap-3 sm:grid-cols-2 ${activos > 0 ? 'lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto]' : 'lg:grid-cols-[1fr_1fr_1fr_1.4fr]'}`}
    >
      <CampoSelect
        etiqueta="Periodo"
        ayuda="Se cuenta por la fecha de la factura o del costo."
        opciones={PERIODOS.map((p) => ({ valor: p.valor, etiqueta: p.etiqueta }))}
        value={f.periodo}
        onChange={(e) => {
          const periodo = e.target.value as Periodo
          cambiar({ periodo: periodo === 'todo' ? null : periodo, desde: null, hasta: null })
        }}
      />
      <CampoSelect
        etiqueta="Estado"
        opcionVacia="Pendiente (todo)"
        opciones={(['VENCIDO', 'POR_VENCER', 'AL_DIA', 'SIN_FECHA', 'PAGADO'] as const).map((e) => ({
          valor: e,
          etiqueta: e === 'PAGADO' ? 'Ya pagado' : ESTADOS[e].etiqueta,
        }))}
        value={f.estado}
        onChange={(e) => cambiar({ estado: e.target.value || null })}
      />
      <CampoSelect
        etiqueta="Atraso"
        ayuda="Cuántos días han pasado desde que se venció."
        opcionVacia="Cualquiera"
        opciones={RANGOS}
        value={f.rango}
        onChange={(e) => cambiar({ rango: e.target.value || null })}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          cambiar({ q: texto.trim() || null })
        }}
      >
        <CampoTexto
          etiqueta="Buscar"
          placeholder={vista === 'pagar' ? 'Proveedor, trabajo o N.º de factura' : 'Cliente, factura o trabajo'}
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </form>
      {activos > 0 && (
        <Boton
          variante="enlace"
          onClick={() => {
            setTexto('')
            cambiar({
              periodo: null,
              desde: null,
              hasta: null,
              estado: null,
              rango: null,
              q: null,
              tercero: null,
              tercero_nombre: null,
              proyecto: null,
            })
          }}
        >
          Quitar filtros ({activos})
        </Boton>
      )}
    </Barra>
  )
}
