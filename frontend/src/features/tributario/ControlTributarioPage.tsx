import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Icono } from '../../components/Icono'
import { Pestanas } from '../../components/Pestanas'
import { conFiltros } from '../cartera/filtros'
import { useEmpresa, type CodigoEmpresa } from '../empresa/EmpresaContext'
import { enlaceExcel, useEmpresasTributarias, usePuedeVerTributario } from './api'
import { isoLocal, leerPeriodo, OPCIONES_PERIODO, textoRango, type FiltroPeriodo, type PresetPeriodo } from './filtros'
import { PanelObligacion } from './PanelObligacion'
import type { Obligacion, Vista } from './types'
import { VistaCalendario } from './VistaCalendario'
import { VistaHistorico } from './VistaHistorico'
import { VistaIva } from './VistaIva'
import { VistaOtros } from './VistaOtros'
import { VistaPerfil } from './VistaPerfil'
import { VistaReservas } from './VistaReservas'
import { VistaResumen } from './VistaResumen'
import { VistaRetenciones } from './VistaRetenciones'
import { VistaSimulador } from './VistaSimulador'

const VISTAS: { valor: Vista; etiqueta: string; conPeriodo: boolean }[] = [
  { valor: 'resumen', etiqueta: 'Resumen', conPeriodo: true },
  { valor: 'iva', etiqueta: 'IVA', conPeriodo: true },
  { valor: 'retenciones', etiqueta: 'Retenciones', conPeriodo: true },
  { valor: 'otros', etiqueta: 'Otros impuestos', conPeriodo: false },
  { valor: 'reservas', etiqueta: 'Mi dinero reservado', conPeriodo: false },
  { valor: 'calendario', etiqueta: 'Calendario', conPeriodo: false },
  { valor: 'historico', etiqueta: 'Histórico', conPeriodo: true },
  { valor: 'simulador', etiqueta: 'Simulador', conPeriodo: false },
  { valor: 'perfil', etiqueta: 'Mi perfil', conPeriodo: false },
]

type Cambios = Record<string, string | number | null>

/**
 * Control tributario (T-67): cuánto se ha generado en impuestos, cuánto reservar y qué viene. Siempre de UN
 * contribuyente (ZËO o JB): con «Ambas» en la barra superior se elige aquí cuál ver. Vista y periodo viven en la URL.
 */
export function ControlTributarioPage() {
  const puedeVer = usePuedeVerTributario()
  return (
    <>
      <EncabezadoPagina
        titulo="Control tributario"
        descripcion="Consulta cuánto has generado en impuestos, cuánto debes reservar y cuáles son tus próximas obligaciones. Las cifras son estimados con lo registrado en la plataforma: el valor que se declara lo confirma tu contador."
      />
      {puedeVer ? (
        <Contenido />
      ) : (
        <Aviso tono="neutro">Para ver el control tributario necesitas un permiso especial. Pídeselo al administrador.</Aviso>
      )}
    </>
  )
}

function Contenido() {
  const [parametros, setParametros] = useSearchParams()
  const [hoyFecha] = useState(() => new Date())
  const hoy = isoLocal(hoyFecha)
  const { empresa: global } = useEmpresa()
  const empresas = useEmpresasTributarias()
  const [obligacion, setObligacion] = useState<number | null>(null)
  const cambiar = (c: Cambios) => setParametros((p) => conFiltros(p, c), { replace: true })

  if (empresas.isError) return <ErrorCarga error={empresas.error} que="el control tributario" onReintentar={empresas.refetch} />
  if (empresas.isPending) return <CargandoBloque filas={6} />
  // ZËO primero: es el contribuyente principal (la sociedad); JB es la persona natural.
  const permitidas = [...empresas.data].sort((a, b) => (a.codigo === 'ZEO' ? -1 : b.codigo === 'ZEO' ? 1 : 0))
  if (permitidas.length === 0) {
    return (
      <Aviso tono="neutro" titulo="Sin contribuyentes asignados">
        Tu usuario no tiene acceso a la información tributaria de ninguna empresa. Pídeselo al administrador.
      </Aviso>
    )
  }

  const elegidaUrl = parametros.get('contribuyente')
  const candidata: string | null = global !== 'AMBAS' ? global : elegidaUrl
  const actual = permitidas.find((e) => e.codigo === candidata) ?? (global === 'AMBAS' ? permitidas[0] : null)
  if (!actual) {
    return (
      <Aviso tono="neutro" titulo="Sin acceso a este contribuyente">
        No tienes acceso a la información tributaria de {global === 'ZEO' ? 'ZËO' : global}. Cambia la empresa en la barra
        de arriba.
      </Aviso>
    )
  }
  const empresa: CodigoEmpresa = actual.codigo
  const vistaUrl = parametros.get('vista') as Vista | null
  const vista: Vista = VISTAS.some((v) => v.valor === vistaUrl) ? (vistaUrl as Vista) : 'resumen'
  const periodo = leerPeriodo(parametros, hoyFecha)
  const conPeriodo = VISTAS.find((v) => v.valor === vista)!.conPeriodo
  const irA = (v: Vista) => cambiar({ vista: v === 'resumen' ? null : v })
  const abrir = (o: Obligacion) => setObligacion(o.id)
  const rango = { desde: periodo.desde, hasta: periodo.hasta }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        {/* Celular: filtros en dos columnas a todo el ancho; desde tableta, en fila con su ancho propio. */}
        <div className="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto sm:flex-wrap">
          {global === 'AMBAS' && permitidas.length > 1 && (
            <div className="sm:w-56">
              <CampoSelect
                etiqueta="Contribuyente"
                value={empresa}
                onChange={(e) => cambiar({ contribuyente: e.target.value })}
                opciones={permitidas.map((e) => ({
                  valor: e.codigo,
                  etiqueta: e.codigo === 'ZEO' ? 'ZËO (sociedad)' : 'JB (persona natural)',
                }))}
                ayuda="Los impuestos se calculan por separado para cada contribuyente (cada NIT)."
              />
            </div>
          )}
          {conPeriodo && <FiltroFechas periodo={periodo} cambiar={cambiar} />}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <a
            href={enlaceExcel(empresa, rango)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-borde-fuerte bg-superficie px-4 font-medium hover:bg-hundido"
          >
            <Icono nombre="descargar" className="size-4" /> Excel
          </a>
          <Link
            to={`/impuestos/informe?${new URLSearchParams({ contribuyente: empresa, desde: rango.desde, hasta: rango.hasta })}`}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-borde-fuerte bg-superficie px-4 font-medium hover:bg-hundido"
          >
            <Icono nombre="imprimir" className="size-4" /> Informe PDF
          </Link>
        </div>
      </div>

      {/* En el resumen ya lo dice la alerta «Completa tu perfil tributario» (sin duplicar avisos). */}
      {actual.faltantes > 0 && vista !== 'perfil' && vista !== 'resumen' && (
        <Aviso tono="alerta">
          A tu perfil tributario le faltan datos: algunas obligaciones pueden no aparecer.{' '}
          <button type="button" className="area-tactil font-medium underline" onClick={() => irA('perfil')}>
            Completar perfil
          </button>
        </Aviso>
      )}

      <Pestanas
        etiqueta="Secciones del control tributario"
        valor={vista}
        onCambio={irA}
        opciones={VISTAS.map((v) => ({ valor: v.valor, etiqueta: v.etiqueta }))}
      />

      {conPeriodo && (
        <p className="text-sm text-tinta-suave" aria-live="polite">
          Mostrando {textoRango(rango)}.
        </p>
      )}

      {vista === 'resumen' && <VistaResumen empresa={empresa} rango={rango} irA={irA} abrirObligacion={abrir} />}
      {vista === 'iva' && <VistaIva empresa={empresa} rango={rango} />}
      {vista === 'retenciones' && <VistaRetenciones empresa={empresa} rango={rango} hoy={hoy} abrirObligacion={abrir} />}
      {vista === 'otros' && <VistaOtros empresa={empresa} hoy={hoy} abrirObligacion={abrir} irAPerfil={() => irA('perfil')} />}
      {vista === 'reservas' && <VistaReservas empresa={empresa} />}
      {vista === 'calendario' && <VistaCalendario empresa={empresa} hoy={hoy} abrirObligacion={abrir} />}
      {vista === 'historico' && <VistaHistorico empresa={empresa} rango={rango} />}
      {vista === 'simulador' && <VistaSimulador empresa={empresa} />}
      {vista === 'perfil' && <VistaPerfil empresa={empresa} />}

      <PanelObligacion id={obligacion} empresa={empresa} onCerrar={() => setObligacion(null)} />
    </div>
  )
}

function FiltroFechas({ periodo, cambiar }: { periodo: FiltroPeriodo; cambiar: (c: Cambios) => void }) {
  return (
    <>
      <div className="sm:w-52">
        <CampoSelect
          etiqueta="Periodo"
          value={periodo.preset}
          onChange={(e) => {
            const p = e.target.value as PresetPeriodo
            cambiar(
              p === 'rango'
                ? { periodo: p, desde: periodo.desde, hasta: periodo.hasta }
                : { periodo: p === 'este_mes' ? null : p, desde: null, hasta: null },
            )
          }}
          opciones={OPCIONES_PERIODO}
        />
      </div>
      {periodo.preset === 'rango' && (
        <>
          <div className="sm:w-44">
            <CampoFecha etiqueta="Desde" valor={periodo.desde} max={periodo.hasta} onCambio={(v) => v && cambiar({ desde: v })} />
          </div>
          <div className="sm:w-44">
            <CampoFecha etiqueta="Hasta" valor={periodo.hasta} min={periodo.desde} onCambio={(v) => v && cambiar({ hasta: v })} />
          </div>
        </>
      )}
    </>
  )
}
