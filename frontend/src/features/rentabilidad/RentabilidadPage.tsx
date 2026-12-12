import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Ayuda } from '../../components/Ayuda'
import { BarraFiltros as Barra } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { CargandoBloque } from '../../components/Esqueleto'
import { BarrasHorizontales } from '../../components/graficos/BarrasHorizontales'
import { GraficoColumnas } from '../../components/graficos/GraficoColumnas'
import { Icono } from '../../components/Icono'
import { Insignia } from '../../components/Insignia'
import { Tabla, type Columna } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoPesos, formatoPesosCorto } from '../../lib/formato'
import { useDebounce } from '../../lib/useDebounce'
import { conFiltros } from '../cartera/filtros'
import { useEmpresa } from '../empresa/EmpresaContext'
import { ESTADOS_PROYECTO, NOMBRES_MES } from '../proyectos/types'
import { usePuedeVerRentabilidad, useRentabilidad } from './api'
import { filtrosActivos, leerFiltros, TODOS_LOS_ANIOS } from './filtros'
import {
  textoPorcentaje,
  tonoMargen,
  type FiltrosRentabilidad,
  type FilaRentabilidad,
  type GrupoRentabilidad,
  type Rentabilidad,
} from './types'

const COLOR_VENTA = 'var(--color-serie-cobrar)'
const COLOR_COSTO = 'var(--color-serie-pagar)'
const COLOR_GANANCIA = 'var(--color-exito)'
const COLOR_PERDIDA = 'var(--color-peligro)'
const ANIOS_ATRAS = 4
const TEXTO_TONO = { peligro: 'text-peligro', alerta: 'text-alerta', exito: '' }

type Cambios = Record<string, string | number | null>

/**
 * Rentabilidad (E7-1, RF-70, RF-71): cuánto deja cada trabajo (valor antes de IVA − costos de proveedores) y, sumado,
 * por mes, cliente y empresa. Solo lee; los filtros viven en la URL.
 */
export function RentabilidadPage() {
  const [parametros, setParametros] = useSearchParams()
  const [anioActual] = useState(() => new Date().getFullYear())
  const filtros = leerFiltros(parametros, anioActual)
  const puedeVer = usePuedeVerRentabilidad()
  const cambiar = (c: Cambios) => setParametros((p) => conFiltros(p, c))

  return (
    <>
      <EncabezadoPagina
        titulo="Rentabilidad"
        descripcion="Cuánto deja cada trabajo: su valor antes de IVA menos lo que se les paga a los proveedores. Los gastos de la empresa (arriendo, nómina, impuestos) no entran aquí."
      />
      {puedeVer ? (
        <>
          <BarraFiltros filtros={filtros} anioActual={anioActual} cambiar={cambiar} />
          <Contenido filtros={filtros} cambiar={cambiar} />
        </>
      ) : (
        <Aviso tono="neutro">Para ver la rentabilidad necesita permiso para ver los proyectos y sus costos.</Aviso>
      )}
    </>
  )
}

function Contenido({ filtros, cambiar }: { filtros: FiltrosRentabilidad; cambiar: (c: Cambios) => void }) {
  const { empresa } = useEmpresa()
  const navegar = useNavigate()
  const { data, isPending, isError, error: errorCarga, refetch, isFetching } = useRentabilidad(empresa, filtros)

  if (isError) return <ErrorCarga error={errorCarga} que="la rentabilidad" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />

  const t = data.totales
  if (t.cantidad === 0) {
    return <Aviso tono="neutro">No hay trabajos con estos filtros.</Aviso>
  }
  const tono = tonoMargen(t.margen, t.porcentaje)

  return (
    <div className={`space-y-6 ${isFetching ? 'opacity-80' : ''}`}>
      <p className="max-w-3xl text-lg" aria-live="polite">
        {frase(data, filtros)}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Tarjeta
          titulo="Vendido (antes de IVA)"
          valor={formatoPesos(t.valor)}
          tono="acento"
          icono="proyectos"
          detalle={`${t.cantidad} ${t.cantidad === 1 ? 'trabajo' : 'trabajos'}`}
        />
        <Tarjeta
          titulo="Costos de proveedores"
          valor={formatoPesos(t.costos)}
          tono="neutro"
          icono="costos"
          detalle={
            t.sin_costos > 0
              ? `${t.sin_costos} ${t.sin_costos === 1 ? 'trabajo' : 'trabajos'} sin costos registrados`
              : 'Todos con costos registrados'
          }
        />
        <Tarjeta
          titulo="Ganancia"
          valor={formatoPesos(t.margen)}
          tono={tono}
          icono="rentabilidad"
          detalle={`${textoPorcentaje(t.porcentaje)} de lo vendido`}
        />
        <Tarjeta
          titulo="Trabajos con pérdida"
          valor={t.con_perdida}
          tono={t.con_perdida > 0 ? 'peligro' : 'exito'}
          detalle={t.con_perdida > 0 ? 'Costaron más de lo que se cobró.' : 'Ninguno costó más de lo cobrado.'}
        />
      </div>

      {t.incompletos > 0 && (
        <Aviso tono="neutro">
          {t.incompletos === 1 ? '1 trabajo no está realizado' : `${t.incompletos} trabajos no están realizados`}: sus
          costos pueden subir.
        </Aviso>
      )}

      {data.por_mes.length > 1 && (
        <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Por mes">
          <GraficoColumnas
            titulo="Vendido y costos, por mes"
            categorias={data.por_mes.map((m) => NOMBRES_MES[mesDe(m) - 1].slice(0, 3))}
            categoriasLargas={data.por_mes.map((m) => `${NOMBRES_MES[mesDe(m) - 1]} ${String(m.clave).slice(0, 4)}`)}
            series={[
              {
                clave: 'valor',
                nombre: 'Vendido',
                color: COLOR_VENTA,
                valores: data.por_mes.map((m) => Number(m.valor)),
              },
              {
                clave: 'costos',
                nombre: 'Costos',
                color: COLOR_COSTO,
                valores: data.por_mes.map((m) => Number(m.costos)),
              },
            ]}
            extraTabla={[{ nombre: 'Ganancia', valores: data.por_mes.map((m) => Number(m.margen)) }]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
            ayuda="El mes es el del trabajo (no el de la factura). La ganancia de cada mes está en la tabla."
          />
        </section>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Por cliente">
          <div className="mb-3 flex items-center gap-1">
            <h2 className="font-semibold">Lo que deja cada cliente</h2>
            <Ayuda sobre="Lo que deja cada cliente">Toque uno para ver solo sus trabajos.</Ayuda>
          </div>
          <BarrasHorizontales
            titulo="Ganancia por cliente"
            filas={data.por_cliente.slice(0, 8).map((c) => barraGrupo(c))}
            elegida={filtros.cliente}
            onElegir={(x) => cambiar({ cliente: x.clave, cliente_nombre: x.etiqueta })}
          />
        </section>
        <section
          className="space-y-6 rounded-xl border border-borde bg-superficie p-5"
          aria-label="Costos por concepto"
        >
          <div>
            <h2 className="mb-3 font-semibold">En qué se van los costos</h2>
            <BarrasHorizontales
              titulo="Costos por concepto"
              vacio="No hay costos registrados."
              filas={data.por_concepto.map((c) => ({
                clave: c.clave,
                etiqueta: c.nombre,
                valor: Number(c.costos),
                texto: formatoPesos(c.costos),
                color: COLOR_COSTO,
                detalle:
                  Number(t.costos) > 0
                    ? `${Math.round((Number(c.costos) / Number(t.costos)) * 100)} % de los costos`
                    : undefined,
              }))}
            />
          </div>
          {data.por_empresa.length > 1 && (
            <div>
              <h2 className="mb-3 font-semibold">Por empresa</h2>
              <BarrasHorizontales
                titulo="Ganancia por empresa"
                filas={data.por_empresa.map((e) => barraGrupo({ ...e, nombre: e.clave === 'ZEO' ? 'ZËO' : 'JB' }))}
              />
            </div>
          )}
        </section>
      </div>

      <section aria-label="Trabajos" className="space-y-3">
        <h2 className="flex items-center gap-1 font-semibold">
          Trabajos
          <Ayuda sobre="Trabajos">
            Toque un trabajo para abrir su ficha. Toque un título de columna para ordenar. Los trabajos cancelados no
            cuentan.
          </Ayuda>
        </h2>
        <Tabla
          titulo="Rentabilidad de cada trabajo"
          columnas={COLUMNAS}
          filas={data.proyectos}
          claveFila={(f) => f.id}
          onFilaClick={(f) => navegar(`/proyectos/${f.id}`)}
        />
      </section>
    </div>
  )
}

function mesDe(g: GrupoRentabilidad): number {
  return Number(String(g.clave).slice(5, 7))
}

function barraGrupo(g: GrupoRentabilidad) {
  const perdida = Number(g.margen) < 0
  return {
    clave: g.clave,
    etiqueta: g.nombre,
    valor: Math.abs(Number(g.margen)),
    texto: formatoPesos(g.margen),
    color: perdida ? COLOR_PERDIDA : COLOR_GANANCIA,
    detalle: `${textoPorcentaje(g.porcentaje)} · ${g.cantidad} ${g.cantidad === 1 ? 'trabajo' : 'trabajos'}${perdida ? ' · pérdida' : ''}`,
  }
}

function frase(d: Rentabilidad, f: FiltrosRentabilidad): string {
  const t = d.totales
  const cuando =
    f.anio === null ? 'En total' : f.mes ? `En ${NOMBRES_MES[f.mes - 1].toLowerCase()} de ${f.anio}` : `En ${f.anio}`
  const trabajos = t.cantidad === 1 ? 'el trabajo dejó' : `los ${t.cantidad} trabajos dejaron`
  const base = `${cuando}, ${trabajos} ${formatoPesos(t.margen)}: el ${textoPorcentaje(t.porcentaje)} de lo vendido.`
  const mejor = d.por_cliente[0]
  if (!f.cliente && d.por_cliente.length > 1 && Number(mejor.margen) > 0) {
    return `${base} El cliente que más dejó fue ${mejor.nombre}.`
  }
  return base
}

const COLUMNAS: Columna<FilaRentabilidad>[] = [
  {
    clave: 'trabajo',
    titulo: 'Trabajo',
    valorOrden: (f) => `${f.cliente_nombre} ${f.referencia}`,
    render: (f) => (
      <span className="block">
        <span className="block font-medium">{[f.cliente_nombre, f.referencia].filter(Boolean).join(' · ')}</span>
        <span className="flex flex-wrap items-center gap-2 text-sm text-tinta-suave">
          {NOMBRES_MES[f.mes - 1]} {f.anio}
          {f.empresa === 'JB' && <span>· JB</span>}
          {!f.completo && (
            <Insignia tono={ESTADOS_PROYECTO[f.estado].tono}>{ESTADOS_PROYECTO[f.estado].etiqueta}</Insignia>
          )}
          {f.sin_costos && <Insignia tono="neutro">Sin costos</Insignia>}
        </span>
      </span>
    ),
  },
  {
    clave: 'valor',
    titulo: 'Vendido',
    alinear: 'derecha',
    valorOrden: (f) => Number(f.valor),
    render: (f) => formatoPesos(f.valor),
  },
  {
    clave: 'costos',
    titulo: 'Costos',
    alinear: 'derecha',
    valorOrden: (f) => Number(f.costos),
    render: (f) => formatoPesos(f.costos),
  },
  {
    clave: 'margen',
    titulo: 'Ganancia',
    alinear: 'derecha',
    valorOrden: (f) => Number(f.margen),
    render: (f) => (
      <span className={`inline-flex items-center gap-1 font-medium ${TEXTO_TONO[tonoMargen(f.margen, f.porcentaje)]}`}>
        {Number(f.margen) < 0 && <Icono nombre="peligro" className="size-4" />}
        {formatoPesos(f.margen)}
      </span>
    ),
  },
  {
    clave: 'porcentaje',
    titulo: '%',
    alinear: 'derecha',
    valorOrden: (f) => (f.porcentaje === null ? -Infinity : Number(f.porcentaje)),
    render: (f) => textoPorcentaje(f.porcentaje),
  },
]

function BarraFiltros({
  filtros: f,
  anioActual,
  cambiar,
}: {
  filtros: FiltrosRentabilidad
  anioActual: number
  cambiar: (c: Cambios) => void
}) {
  const [texto, setTexto] = useState(f.q)
  const buscado = useDebounce(texto.trim(), 400)
  // La búsqueda se aplica sola mientras se escribe, como en el resto de módulos (sin Enter ni salir del campo).
  useEffect(() => {
    if (buscado !== f.q) cambiar({ q: buscado || null })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia lo escrito
  }, [buscado])
  const activos = filtrosActivos(f)
  const anios = Array.from({ length: ANIOS_ATRAS + 1 }, (_, i) => anioActual - i)

  return (
    <Barra
      activos={activos}
      className={`grid gap-3 sm:grid-cols-2 ${activos > 0 ? 'lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto]' : 'lg:grid-cols-[1fr_1fr_1fr_1.4fr]'}`}
      pie={
        <>
          {f.cliente && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => cambiar({ cliente: null, cliente_nombre: null })}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-acento-suave pr-2 pl-3 text-sm font-medium text-acento transition-colors hover:bg-acento/15"
                aria-label={`Quitar filtro: ${f.clienteNombre || 'Cliente elegido'}`}
              >
                {f.clienteNombre || 'Cliente elegido'} <Icono nombre="cerrar" className="size-3.5" />
              </button>
            </div>
          )}
        </>
      }
    >
      <CampoSelect
        etiqueta="Año"
        opciones={[
          ...anios.map((a) => ({ valor: String(a), etiqueta: String(a) })),
          { valor: TODOS_LOS_ANIOS, etiqueta: 'Todos los años' },
        ]}
        value={f.anio === null ? TODOS_LOS_ANIOS : String(f.anio)}
        onChange={(e) => cambiar({ anio: e.target.value === String(anioActual) ? null : e.target.value })}
      />
      <CampoSelect
        etiqueta="Mes"
        opcionVacia="Todo el año"
        opciones={NOMBRES_MES.map((m, i) => ({ valor: String(i + 1), etiqueta: m }))}
        value={f.mes ? String(f.mes) : ''}
        onChange={(e) => cambiar({ mes: e.target.value || null })}
        disabled={f.anio === null}
      />
      <CampoSelect
        etiqueta="Estado del trabajo"
        opcionVacia="Sin cancelados"
        opciones={(['REALIZADO', 'EN_CURSO', 'PROGRAMADO'] as const).map((e) => ({
          valor: e,
          etiqueta: ESTADOS_PROYECTO[e].etiqueta,
        }))}
        value={f.estado}
        onChange={(e) => cambiar({ estado: e.target.value || null })}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          cambiar({ q: texto.trim() || null })
        }}
      >
        <CampoTexto
          etiqueta="Buscar"
          placeholder="Cliente o trabajo"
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
            cambiar({ mes: null, estado: null, q: null, cliente: null, cliente_nombre: null })
          }}
        >
          Quitar filtros ({activos})
        </Boton>
      )}
    </Barra>
  )
}
