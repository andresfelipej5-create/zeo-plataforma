import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { ErrorCarga } from '../../components/ErrorCarga'
import { EnlaceIr } from '../../components/EnlaceIr'
import { CargandoAccesible, Esqueleto } from '../../components/Esqueleto'
import { EstadoVacio } from '../../components/EstadoVacio'
import { Icono, type NombreIcono } from '../../components/Icono'
import { aCentavos } from '../../lib/dinero'
import { usePermiso, useAuth } from '../auth/AuthContext'
import { useLadoCartera } from '../cartera/api'
import { leerFiltros } from '../cartera/filtros'
import { fraseLado } from '../cartera/frases'
import { usePorPagar } from '../costos/api'
import { hoyLocal } from '../costos/fechas'
import { fraseDeuda } from '../costos/frases'
import { useEmpresa } from '../empresa/EmpresaContext'
import type { DiaAgendado } from '../proyectos/types'
import { BotonEscuchar } from './BotonEscuchar'
import { fechaLarga, horaHablada, nombreTrabajo, saludo, textoParaEscuchar } from './mensajes'
import { useRecordatorio } from './useRecordatorio'

const PUNTO_EMPRESA = { ZEO: 'bg-marca', JB: 'bg-jb' } as const

/** Celular: hora y empresa arriba, el nombre completo debajo (hasta dos líneas). Desde tableta: una sola fila. */
function TarjetaTrabajo({ dia }: { dia: DiaAgendado }) {
  return (
    <li>
      <Link
        to={`/proyectos/${dia.proyecto}`}
        className="group grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta transition-[box-shadow,border-color] duration-150 hover:border-borde-fuerte hover:shadow-elevada sm:grid-cols-[6rem_minmax(0,1fr)_auto_auto] sm:gap-x-4"
      >
        <span className="col-start-1 row-start-1 flex items-center gap-1.5 text-sm font-medium text-tinta-suave tabular-nums">
          <Icono nombre="reloj" className="size-4" />
          {dia.hora_inicio ? horaHablada(dia.hora_inicio) : 'Sin hora'}
        </span>
        <span className="col-span-2 col-start-1 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1">
          <span className="line-clamp-2 font-semibold sm:line-clamp-1">{nombreTrabajo(dia)}</span>
          <span className="block truncate text-sm text-tinta-suave">
            {[dia.descripcion, dia.proyecto_descripcion].filter(Boolean).join(' · ') || 'Sin descripción'}
          </span>
        </span>
        <span className="col-start-2 row-start-1 flex items-center gap-1.5 text-sm text-tinta-suave sm:col-start-3">
          <span aria-hidden="true" className={`size-2 rounded-full ${PUNTO_EMPRESA[dia.empresa_codigo]}`} />
          {dia.empresa_codigo === 'ZEO' ? 'ZËO' : 'JB'}
        </span>
        <Icono
          nombre="flecha-derecha"
          className="col-start-3 row-span-2 row-start-1 size-4 text-tinta-tenue transition-transform duration-150 group-hover:translate-x-0.5 sm:col-start-4 sm:row-span-1"
        />
      </Link>
    </li>
  )
}

function Grupo({ titulo, dias, vacio }: { titulo: string; dias: DiaAgendado[]; vacio: string }) {
  return (
    <section aria-label={titulo} className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {titulo}
        {dias.length > 0 && (
          <span className="rounded-full bg-hundido px-2 py-0.5 text-xs font-medium text-tinta-suave tabular-nums">
            {dias.length}
          </span>
        )}
      </h2>
      {dias.length ? (
        <ul className="space-y-2">
          {dias.map((d) => (
            <TarjetaTrabajo key={d.id} dia={d} />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-borde-fuerte px-4 py-5 text-center text-tinta-suave">
          {vacio}
        </p>
      )}
    </section>
  )
}

/** «Su día»: la plataforma saluda, cuenta qué hay hoy y mañana, y recuerda lo que falta por agendar (T-34). */
export function InicioPage() {
  const { usuario } = useAuth()
  const navegar = useNavigate()
  const puedeAgendar = usePermiso('proyectos.add_programacion')
  const puedeCotizar = usePermiso('cotizaciones.add_cotizacion')
  const { permitido, agenda, resumen, cargando, error, errorCarga, reintentar, pendiente, marcarVisto } =
    useRecordatorio()
  const [hora] = useState(() => new Date().getHours())
  const nombre = usuario?.first_name || usuario?.username || ''

  // Abrir «Su día» cuenta como haber visto el recordatorio de hoy.
  useEffect(() => {
    if (pendiente) marcarVisto()
  }, [pendiente, marcarVisto])

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="space-y-1.5">
        {agenda && (
          <p className="flex items-center gap-2 text-sm font-medium text-tinta-suave">
            <Icono nombre="dia" className="size-4" />
            Hoy es {fechaLarga(agenda.hoy)}.
          </p>
        )}
        <h1 className="text-[2.75rem] leading-[0.95] font-[650] tracking-[-0.025em] font-stretch-condensed sm:text-[3.75rem]">
          {saludo(hora, nombre)}
        </h1>
      </header>

      {!permitido && <Aviso tono="neutro">Tu usuario no tiene acceso al calendario de trabajos.</Aviso>}
      {error && <ErrorCarga error={errorCarga} que="tu día" onReintentar={reintentar} />}
      {cargando && (
        <div className="space-y-3 rounded-2xl border border-borde bg-superficie p-6">
          <CargandoAccesible texto="Revisando tu calendario…" />
          <Esqueleto className="h-5 w-3/4" />
          <Esqueleto className="h-5 w-1/2" />
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="space-y-8">
          {agenda && resumen && (
            <>
              <section
                aria-label="Resumen del día"
                className="relative overflow-hidden rounded-2xl border border-borde border-l-4 border-l-marca bg-superficie p-6 sm:p-7"
              >
                <div className="relative space-y-2 text-lg leading-relaxed">
                  {resumen.frases.map((f) => (
                    <p key={f}>{f}</p>
                  ))}
                </div>
                <div className="relative mt-5 flex flex-wrap gap-3">
                  <BotonEscuchar texto={textoParaEscuchar(nombre, hora, agenda)} etiqueta="Escuchar mi día" />
                  {agenda.sin_agendar > 0 && (
                    <Boton
                      variante="secundario"
                      icono="agendar"
                      onClick={() => navegar('/proyectos?agendado=false&estado=PROGRAMADO')}
                    >
                      Ver los que faltan por agendar
                    </Boton>
                  )}
                </div>
              </section>

              {/* Con la semana libre, un solo aviso (antes salían tres cajas vacías que repetían lo mismo). */}
              {resumen.hoy.length + resumen.manana.length + resumen.proximos.length > 0 && (
                <>
                  <Grupo titulo="Hoy" dias={resumen.hoy} vacio="Nada agendado para hoy." />
                  <Grupo titulo="Mañana" dias={resumen.manana} vacio="Nada agendado para mañana." />
                  {resumen.proximos.length > 0 && <Grupo titulo="Esta semana" dias={resumen.proximos} vacio="" />}
                </>
              )}
            </>
          )}
          {agenda && resumen && resumen.hoy.length + resumen.manana.length + resumen.proximos.length === 0 && (
            <EstadoVacio
              icono="calendario"
              titulo="La semana está libre"
              descripcion="Cuando agendes un trabajo, aparecerá aquí con su hora."
            />
          )}
        </div>

        <aside className="space-y-6" aria-label="Recordatorios y atajos">
          <RecordatorioCobros />
          <RecordatorioPagos />
          <section aria-label="Atajos" className="space-y-3">
            <h2 className="text-lg font-semibold">¿Qué quieres hacer?</h2>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {puedeAgendar && agenda && (
                <Atajo
                  icono="agendar"
                  titulo="Agendar un trabajo"
                  detalle="Con o sin cotización"
                  a={`/calendario?nuevo=${agenda.hoy}`}
                />
              )}
              {puedeCotizar && (
                <Atajo
                  icono="cotizaciones"
                  titulo="Hacer una cotización"
                  detalle="Paso a paso"
                  a="/cotizaciones/nueva"
                />
              )}
              <Atajo icono="calendario" titulo="Ver el calendario" detalle="Todo el mes" a="/calendario" />
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

/** Tarjeta de recordatorio de dinero: rojo si hay algo vencido, ámbar si solo hay por vencer. */
function TarjetaRecordatorio({
  titulo,
  frase,
  urgente,
  enlace,
  textoEnlace,
}: {
  titulo: string
  frase: string
  urgente: boolean
  enlace: string
  textoEnlace: string
}) {
  return (
    <section
      aria-label={titulo}
      className="space-y-3 rounded-2xl border border-borde bg-superficie p-5 shadow-tarjeta motion-safe:animate-aparecer"
    >
      <div className="flex items-center gap-3">
        <span
          className={`flex size-9 items-center justify-center rounded-full ${
            urgente ? 'bg-peligro-suave text-peligro' : 'bg-alerta-suave text-alerta'
          }`}
        >
          <Icono nombre={urgente ? 'peligro' : 'reloj'} className="size-5" />
        </span>
        <h2 className="text-lg font-semibold">{titulo}</h2>
      </div>
      <p className="leading-relaxed">{frase}</p>
      <div className="flex flex-wrap items-center gap-3">
        <BotonEscuchar texto={frase} etiqueta="Escuchar" />
        <EnlaceIr a={enlace} className="min-h-11">
          {textoEnlace}
        </EnlaceIr>
      </div>
    </section>
  )
}

/** Si hay pagos a proveedores vencidos o por vencer, la plataforma lo dice (E4-3). Si todo está al día, calla. */
function RecordatorioPagos() {
  const { empresa } = useEmpresa()
  const puedeVer = usePermiso('costos.view_costoproyecto')
  const { data } = usePorPagar(empresa, puedeVer)
  if (!data || (aCentavos(data.vencido) === 0n && aCentavos(data.por_vencer) === 0n)) return null
  return (
    <TarjetaRecordatorio
      titulo="Pagos a proveedores"
      frase={fraseDeuda(data)}
      urgente={aCentavos(data.vencido) > 0n}
      enlace="/cartera?vista=pagar"
      textoEnlace="Ver lo que se debe"
    />
  )
}

/** Si hay facturas vencidas o por vencer, la plataforma lo dice (E6-5). Si todo está al día, calla. */
function RecordatorioCobros() {
  const { empresa } = useEmpresa()
  const veRecaudos = usePermiso('recaudos.view_recaudo')
  const veFacturas = usePermiso('facturacion.view_documentocobro')
  const puedeVer = veRecaudos && veFacturas
  const [filtros] = useState(() => leerFiltros(new URLSearchParams(), hoyLocal()))
  const { data } = useLadoCartera('COBRAR', empresa, filtros, puedeVer)
  if (!data) return null
  const t = data.totales
  if (aCentavos(t.vencido) === 0n && aCentavos(t.por_vencer) === 0n) return null
  return (
    <TarjetaRecordatorio
      titulo="Lo que te deben"
      frase={fraseLado('COBRAR', t, data.dias_por_vencer)}
      urgente={aCentavos(t.vencido) > 0n}
      enlace="/cartera?vista=cobrar&estado=VENCIDO"
      textoEnlace="Ver a quién cobrarle"
    />
  )
}

function Atajo({ icono, titulo, detalle, a }: { icono: NombreIcono; titulo: string; detalle: string; a: string }) {
  return (
    <Link
      to={a}
      className="group flex items-center gap-3 rounded-xl border border-borde bg-superficie p-4 shadow-tarjeta transition-[box-shadow,border-color,transform] duration-150 hover:border-borde-fuerte hover:shadow-elevada motion-safe:hover:-translate-y-px"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-acento-suave text-acento">
        <Icono nombre={icono} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{titulo}</span>
        <span className="text-sm text-tinta-suave">{detalle}</span>
      </span>
      <Icono
        nombre="flecha-derecha"
        className="size-4 text-tinta-tenue transition-transform duration-150 group-hover:translate-x-0.5"
      />
    </Link>
  )
}
