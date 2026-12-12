import { Aviso } from '../../components/Aviso'
import { Ayuda } from '../../components/Ayuda'
import { Boton } from '../../components/Boton'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { BarrasHorizontales } from '../../components/graficos/BarrasHorizontales'
import { GraficoColumnas } from '../../components/graficos/GraficoColumnas'
import { Icono } from '../../components/Icono'
import { notificar } from '../../components/notificar'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoPesos, formatoPesosCorto } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useRevisarAlerta, useTablero } from './api'
import { COLOR } from './colores'
import { ListaObligaciones, PorValidar, Seccion } from './comunes'
import type { Rango } from './filtros'
import { GLOSARIO, textoVariacion } from './textos'
import { NOMBRE_IMPUESTO, NOMBRE_RESERVA, type Alerta, type Indicador, type Obligacion, type Vista } from './types'


const TONO_ALERTA = { peligro: 'peligro', alerta: 'alerta', neutro: 'neutro', exito: 'exito' } as const

/**
 * Resumen: primero las tres respuestas (cuánto debo, cuánto tengo reservado, qué hago ahora); después las alertas y
 * las cifras del periodo filtrado con sus gráficos.
 */
export function VistaResumen({
  empresa,
  rango,
  irA,
  abrirObligacion,
}: {
  empresa: CodigoEmpresa
  rango: Rango
  irA: (v: Vista) => void
  abrirObligacion: (o: Obligacion) => void
}) {
  const { data, isPending, isError, error, refetch, isFetching } = useTablero(empresa, rango)
  if (isError) return <ErrorCarga error={error} que="el control tributario" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />

  const c = data.claves
  const ind = data.indicadores
  const diferencia = Number(c.diferencia)
  const serie = data.serie
  const categorias = serie.map((m) => m.nombre.slice(0, 3))
  const largas = serie.map((m) => m.nombre)

  return (
    <div className={`space-y-6 ${isFetching ? 'opacity-80' : ''}`}>
      <div className="grid gap-4 lg:grid-cols-3">
        <Respuesta pregunta="¿Cuánto debo aproximadamente?" ayuda={GLOSARIO.debo}>
          <p className="text-3xl font-semibold tabular-nums">{formatoPesos(c.debo)}</p>
          <p className="mt-1 text-tinta-suave">
            {c.obligaciones_pendientes === 0
              ? c.obligaciones_creadas
                ? 'No tienes obligaciones pendientes.'
                : 'Aún no has creado las obligaciones del año: sin ellas no se puede calcular.'
              : `${c.obligaciones_pendientes} ${c.obligaciones_pendientes === 1 ? 'obligación pendiente' : 'obligaciones pendientes'}`}
          </p>
          {c.debo_por_validar && (
            <div className="mt-2">
              <PorValidar texto="Incluye estimados por validar" />
            </div>
          )}
        </Respuesta>

        <Respuesta pregunta="¿Cuánto tengo reservado?" ayuda={GLOSARIO.reservado}>
          <p className="text-3xl font-semibold tabular-nums">{formatoPesos(c.reservado)}</p>
          <p className="mt-1 text-tinta-suave">
            {Number(c.con_soporte_bancario) > 0
              ? `${formatoPesos(c.con_soporte_bancario)} con soporte bancario`
              : 'Nada transferido a otra cuenta todavía'}
          </p>
          {diferencia > 0 ? (
            <p className="mt-2 flex items-start gap-1.5 text-alerta">
              <Icono nombre="alerta" className="mt-0.5 size-4" />
              Te recomendamos reservar {formatoPesos(c.diferencia)} adicionales.
            </p>
          ) : (
            Number(c.recomendado) > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-exito">
                <Icono nombre="exito" className="mt-0.5 size-4" />
                Cubre lo estimado.
              </p>
            )
          )}
          <Boton variante="enlace" onClick={() => irA('reservas')}>
            Ver mi dinero reservado
          </Boton>
        </Respuesta>

        <Respuesta pregunta="¿Qué debo hacer próximamente?" ayuda={GLOSARIO.proximas}>
          {c.proximas.length === 0 ? (
            <p className="text-tinta-suave">
              {c.sin_fecha > 0
                ? `Tienes ${c.sin_fecha} obligaciones sin fecha oficial cargada.`
                : 'Nada pendiente con fecha. Revisa tu perfil para que el calendario esté completo.'}
            </p>
          ) : (
            <ListaObligaciones obligaciones={c.proximas.slice(0, 3)} hoy={data.hoy} onElegir={abrirObligacion} />
          )}
          <Boton variante="enlace" onClick={() => irA('calendario')}>
            Ver el calendario
          </Boton>
        </Respuesta>
      </div>

      <Alertas alertas={data.alertas} empresa={empresa} irA={irA} />

      <div>
        <h2 className="mb-3 flex items-center gap-1 font-semibold">
          Cifras del periodo
          <Ayuda sobre="Cifras del periodo">
            {GLOSARIO.periodicidad} El porcentaje compara con el mismo número de meses justo antes.
          </Ayuda>
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <TarjetaIndicador titulo="IVA generado" i={ind.iva_generado} />
          <TarjetaIndicador
            titulo="IVA descontable validado"
            i={ind.iva_descontable}
            extra={Number(ind.iva_descontable.por_revisar) > 0 ? `${formatoPesos(ind.iva_descontable.por_revisar)} por revisar` : undefined}
          />
          <TarjetaIndicador titulo="IVA estimado por pagar" i={ind.iva_estimado} tono="acento" />
          <TarjetaIndicador titulo="IVA ya recibido" i={ind.iva_recaudado} />
          <TarjetaIndicador titulo="Retenciones a tu favor" i={ind.retenciones_recibidas} tono="exito" icono="exito" />
          <Tarjeta
            titulo="Retenciones por pagar"
            valor={formatoPesos(ind.retenciones_por_pagar.valor)}
            tono={Number(ind.retenciones_por_pagar.valor) > 0 ? 'alerta' : 'neutro'}
            detalle="Practicadas a proveedores, sin pagar a la DIAN"
          />
          <Tarjeta titulo="Dinero reservado" valor={formatoPesos(ind.dinero_reservado.valor)} icono="reservas" detalle="Saldo de tus reservas hoy" />
          <Tarjeta
            titulo="Vencen en 30 días"
            valor={ind.proximas_obligaciones.valor}
            tono={Number(ind.proximas_obligaciones.valor) > 0 ? 'alerta' : 'exito'}
            icono="calendario"
            detalle={Number(ind.proximas_obligaciones.valor) === 1 ? 'obligación' : 'obligaciones'}
          />
        </div>
      </div>

      {serie.length < 2 && (
        <p className="text-sm text-tinta-suave">
          Para ver la tendencia mes a mes, elige en «Periodo» un rango de varios meses (por ejemplo, «Últimos 6 meses»).
        </p>
      )}
      <div className="grid gap-6 xl:grid-cols-2">
        {serie.length >= 2 && (
          <>
        <Seccion titulo="IVA generado y descontable" ayuda={`${GLOSARIO.iva_generado} ${GLOSARIO.iva_descontable}`}>
          <GraficoColumnas
            titulo="IVA generado y descontable por mes"
            categorias={categorias}
            categoriasLargas={largas}
            series={[
              { clave: 'gen', nombre: 'Generado', color: COLOR.generado, valores: serie.map((m) => Number(m.iva_generado)) },
              { clave: 'desc', nombre: 'Descontable', color: COLOR.descontable, valores: serie.map((m) => Number(m.iva_descontable)) },
            ]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
          />
        </Seccion>
        <Seccion titulo="IVA estimado por pagar" ayuda={GLOSARIO.iva_estimado}>
          <GraficoColumnas
            titulo="IVA estimado por mes"
            categorias={categorias}
            categoriasLargas={largas}
            series={[{ clave: 'est', nombre: 'Estimado', color: COLOR.estimado, valores: serie.map((m) => Number(m.iva_estimado)) }]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
            ayuda="Cada mes se muestra por separado para ver la tendencia; se declara por el periodo legal de tu perfil."
          />
        </Seccion>
        <Seccion titulo="Retenciones" ayuda={`${GLOSARIO.retenciones_recibidas} ${GLOSARIO.retenciones_practicadas}`}>
          <GraficoColumnas
            titulo="Retenciones por mes"
            categorias={categorias}
            categoriasLargas={largas}
            series={[
              { clave: 'rec', nombre: 'A tu favor', color: COLOR.recibidas, valores: serie.map((m) => Number(m.retenciones_recibidas)) },
              { clave: 'pra', nombre: 'Por pagar (practicadas)', color: COLOR.practicadas, valores: serie.map((m) => Number(m.retenciones_practicadas)) },
            ]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
          />
        </Seccion>
        <Seccion titulo="Ventas antes de IVA" ayuda={GLOSARIO.ventas}>
          <GraficoColumnas
            titulo="Ventas por mes"
            categorias={categorias}
            categoriasLargas={largas}
            series={[{ clave: 'ven', nombre: 'Ventas', color: COLOR.generado, valores: serie.map((m) => Number(m.ventas)) }]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
          />
        </Seccion>
          </>
        )}
        <Seccion titulo="Lo que debes, por impuesto" ayuda="Saldo pendiente de las obligaciones ya iniciadas, agrupado por impuesto.">
          <BarrasHorizontales
            titulo="Pendiente por impuesto"
            vacio="No hay obligaciones pendientes."
            filas={data.comparativo_obligaciones
              .filter((x) => Number(x.saldo) > 0)
              .map((x) => ({
                clave: x.impuesto,
                etiqueta: NOMBRE_IMPUESTO[x.impuesto] ?? x.impuesto,
                valor: Number(x.saldo),
                texto: formatoPesos(x.saldo),
                color: COLOR.estimado,
              }))}
          />
        </Seccion>
        <Seccion titulo="Reservado frente a lo recomendado" ayuda={GLOSARIO.reservado}>
          <BarrasHorizontales
            titulo="Reservas"
            vacio="Aún no tienes reservas. Créalas en «Mi dinero reservado»."
            filas={data.reservas.map((r) => ({
              clave: String(r.id),
              etiqueta: r.nombre || NOMBRE_RESERVA[r.tipo],
              valor: Number(r.saldo),
              texto: formatoPesos(r.saldo),
              color: Number(r.diferencia) > 0 ? COLOR.falta : COLOR.reservado,
              detalle:
                Number(r.recomendado) > 0
                  ? `Recomendado ${formatoPesos(r.recomendado)}${Number(r.diferencia) > 0 ? ` · faltan ${formatoPesos(r.diferencia)}` : ''}`
                  : undefined,
            }))}
          />
        </Seccion>
      </div>
    </div>
  )
}

function Respuesta({ pregunta, ayuda, children }: { pregunta: string; ayuda: string; children: React.ReactNode }) {
  return (
    <section aria-label={pregunta} className="flex flex-col rounded-xl border border-borde bg-superficie p-5 shadow-tarjeta">
      <h2 className="mb-2 flex items-center gap-1 text-base font-semibold text-tinta-suave">
        {pregunta}
        <Ayuda sobre={pregunta}>{ayuda}</Ayuda>
      </h2>
      <div className="flex flex-1 flex-col items-start">{children}</div>
    </section>
  )
}

function TarjetaIndicador({
  titulo,
  i,
  tono = 'neutro',
  icono,
  extra,
}: {
  titulo: string
  i: Indicador
  tono?: 'neutro' | 'acento' | 'exito'
  icono?: 'exito'
  extra?: string
}) {
  const v = textoVariacion(i.variacion)
  const detalle = [v ? `${v} frente al periodo anterior` : 'Sin periodo anterior para comparar', extra]
    .filter(Boolean)
    .join(' · ')
  return <Tarjeta titulo={titulo} valor={formatoPesos(String(i.valor))} tono={tono} icono={icono} detalle={detalle} />
}

function Alertas({ alertas, empresa, irA }: { alertas: Alerta[]; empresa: CodigoEmpresa; irA: (v: Vista) => void }) {
  const revisar = useRevisarAlerta(empresa)
  if (alertas.length === 0) return null
  return (
    <section aria-label="Alertas" className="space-y-2">
      {alertas.map((a) => (
        <Aviso key={a.clave} tono={TONO_ALERTA[a.tono]} titulo={a.titulo}>
          <p>{a.mensaje}</p>
          <div className="mt-1 flex flex-wrap gap-x-4">
            <Boton variante="enlace" onClick={() => irA(a.seccion)}>
              Ver detalle
            </Boton>
            <Boton
              variante="enlace"
              disabled={revisar.isPending}
              onClick={() =>
                revisar.mutate(a.clave, {
                  onSuccess: () => notificar('Alerta marcada como revisada. Volverá si la situación cambia.'),
                })
              }
            >
              Marcar como revisada
            </Boton>
          </div>
        </Aviso>
      ))}
    </section>
  )
}
