import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoTexto } from '../../components/CampoTexto'
import { Dialogo } from '../../components/Dialogo'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { Insignia } from '../../components/Insignia'
import { notificar } from '../../components/notificar'
import { PanelLateral } from '../../components/PanelLateral'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import {
  useAnularMovimiento,
  useCrearReserva,
  useMovimientoReserva,
  useMovimientos,
  usePermisosTributario,
  useReservas,
} from './api'
import { Cifra, Seccion } from './comunes'
import { isoLocal } from './filtros'
import { GLOSARIO } from './textos'
import { NOMBRE_MOVIMIENTO, NOMBRE_RESERVA, type Reserva, type TipoMovimiento, type TipoReserva } from './types'

type Accion = { reserva: Reserva; tipo: Exclude<TipoMovimiento, 'PAGO_IMPUESTO'> }

const TEXTO_ACCION = {
  APARTADO: { titulo: 'Anotar dinero apartado', boton: 'Anotar' },
  TRANSFERENCIA: { titulo: 'Registrar transferencia', boton: 'Registrar' },
  RETIRO: { titulo: 'Sacar dinero de la reserva', boton: 'Registrar retiro' },
} as const

/**
 * «Mi dinero reservado para impuestos»: cuánto conviene tener (lo pendiente de cada impuesto), cuánto hay, cuánto se
 * usó y la diferencia. Distingue lo anotado (sin movimiento bancario) de lo transferido de verdad (con referencia).
 */
export function VistaReservas({ empresa }: { empresa: CodigoEmpresa }) {
  const { data, isPending, isError, error, refetch, isFetching } = useReservas(empresa)
  const permisos = usePermisosTributario()
  const crear = useCrearReserva(empresa)
  const [accion, setAccion] = useState<Accion | null>(null)
  const [verMovs, setVerMovs] = useState<Reserva | null>(null)
  if (isError) return <ErrorCarga error={error} que="tus reservas" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />

  const tiposCreados = new Set(data.reservas.map((r) => r.tipo))
  const porCrear = (['IVA', 'RETENCIONES', 'RENTA', 'ICA'] as TipoReserva[]).filter((t) => !tiposCreados.has(t))
  const crearReserva = (tipo: TipoReserva) =>
    crear.mutate(
      { tipo },
      {
        onSuccess: () => notificar(`${NOMBRE_RESERVA[tipo]} creada.`),
        onError: (e) => notificar(erroresDeApi(e).general ?? 'No se pudo crear.', { tono: 'peligro' }),
      },
    )

  return (
    <div className={`space-y-5 ${isFetching ? 'opacity-80' : ''}`}>
      {Number(data.diferencia) > 0 ? (
        <Aviso tono="alerta" titulo="Te falta reservar dinero">
          Te recomendamos reservar {formatoPesos(data.diferencia)} adicionales para cubrir el valor estimado de tus
          obligaciones.
        </Aviso>
      ) : Number(data.recomendado) > 0 ? (
        <Aviso tono="exito">Lo que tienes reservado cubre el valor estimado de tus obligaciones pendientes.</Aviso>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-5">
        <Tarjeta titulo="Recomendado" valor={formatoPesos(data.recomendado)} detalle="Lo pendiente de tus obligaciones" />
        <Tarjeta titulo="Reservado hoy" valor={formatoPesos(data.reservado)} tono="acento" icono="reservas" detalle="Saldo de todas tus reservas" />
        <Tarjeta titulo="Con soporte bancario" valor={formatoPesos(data.con_soporte_bancario)} detalle="Transferido a otra cuenta" />
        <Tarjeta titulo="Usado en impuestos" valor={formatoPesos(data.utilizado)} detalle="Pagos hechos desde las reservas" />
        <Tarjeta
          titulo={Number(data.sobrante) > 0 ? 'Sobra' : 'Falta'}
          valor={formatoPesos(Number(data.sobrante) > 0 ? data.sobrante : data.diferencia)}
          tono={Number(data.diferencia) > 0 ? 'alerta' : 'exito'}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {data.reservas.map((r) => (
          <Seccion
            key={r.id}
            titulo={r.nombre || NOMBRE_RESERVA[r.tipo]}
            ayuda={GLOSARIO.reserva_anotada}
            acciones={
              Number(r.diferencia) > 0 ? (
                <Insignia tono="alerta">Faltan {formatoPesos(r.diferencia)}</Insignia>
              ) : Number(r.recomendado) > 0 ? (
                <Insignia tono="exito">Cubierta</Insignia>
              ) : undefined
            }
          >
            <p className="text-2xl font-semibold tabular-nums">{formatoPesos(r.saldo)}</p>
            <div className="mt-2 text-sm">
              <Cifra etiqueta="Recomendado" valor={r.recomendado} />
              <Cifra etiqueta="Anotado (sin movimiento bancario)" valor={r.apartado} />
              <Cifra etiqueta="Transferido" valor={r.transferido} />
              <Cifra etiqueta="Usado en impuestos" valor={r.pagado} />
              <Cifra etiqueta="Retirado" valor={r.retirado} />
            </div>
            {r.cuenta && <p className="mt-1 text-sm text-tinta-suave">Cuenta: {r.cuenta}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {permisos.reservar && (
                <>
                  <Boton tamano="sm" icono="mas" onClick={() => setAccion({ reserva: r, tipo: 'APARTADO' })}>
                    Apartar
                  </Boton>
                  <Boton tamano="sm" variante="secundario" onClick={() => setAccion({ reserva: r, tipo: 'TRANSFERENCIA' })}>
                    Transferí
                  </Boton>
                  <Boton tamano="sm" variante="secundario" onClick={() => setAccion({ reserva: r, tipo: 'RETIRO' })}>
                    Sacar
                  </Boton>
                </>
              )}
              <Boton tamano="sm" variante="fantasma" icono="ver" onClick={() => setVerMovs(r)}>
                Movimientos
              </Boton>
            </div>
          </Seccion>
        ))}
        {data.sin_reserva.map((s) => (
          <Seccion key={s.tipo} titulo={NOMBRE_RESERVA[s.tipo]}>
            <p className="text-tinta-suave">
              Te conviene apartar {formatoPesos(s.recomendado)} para este impuesto y aún no tienes una reserva.
            </p>
            {permisos.crearReserva && (
              <Boton className="mt-3" tamano="sm" icono="mas" cargando={crear.isPending} onClick={() => crearReserva(s.tipo)}>
                Crear reserva
              </Boton>
            )}
          </Seccion>
        ))}
      </div>

      {permisos.crearReserva && porCrear.filter((t) => !data.sin_reserva.some((s) => s.tipo === t)).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-tinta-suave">Crear otra reserva:</span>
          {porCrear
            .filter((t) => !data.sin_reserva.some((s) => s.tipo === t))
            .map((t) => (
              <Boton key={t} tamano="sm" variante="secundario" icono="mas" onClick={() => crearReserva(t)}>
                {NOMBRE_RESERVA[t]}
              </Boton>
            ))}
        </div>
      )}

      <PanelLateral
        abierto={accion !== null}
        titulo={accion ? TEXTO_ACCION[accion.tipo].titulo : ''}
        subtitulo={accion?.reserva.nombre}
        onCerrar={() => setAccion(null)}
      >
        {accion && <FormMovimiento key={`${accion.reserva.id}-${accion.tipo}`} accion={accion} empresa={empresa} onListo={() => setAccion(null)} />}
      </PanelLateral>
      <PanelMovimientos reserva={verMovs} empresa={empresa} onCerrar={() => setVerMovs(null)} />
    </div>
  )
}

function FormMovimiento({ accion, empresa, onListo }: { accion: Accion; empresa: CodigoEmpresa; onListo: () => void }) {
  const mover = useMovimientoReserva(empresa)
  const r = accion.reserva
  const sugerido = accion.tipo !== 'RETIRO' && Number(r.diferencia) > 0 ? r.diferencia : ''
  const [valor, setValor] = useState(sugerido)
  const [fecha, setFecha] = useState(() => isoLocal(new Date()))
  const [descripcion, setDescripcion] = useState('')
  const [referencia, setReferencia] = useState('')
  const errores = mover.error ? erroresDeApi(mover.error) : null
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        mover.mutate(
          { reserva: r.id, tipo: accion.tipo, fecha, valor, descripcion, referencia },
          {
            onSuccess: () => {
              notificar('Movimiento guardado.')
              onListo()
            },
          },
        )
      }}
    >
      <p className="text-tinta-suave">
        {accion.tipo === 'APARTADO' &&
          'Solo queda anotado: el dinero sigue en tu cuenta de siempre, pero la plataforma lo cuenta como reservado.'}
        {accion.tipo === 'TRANSFERENCIA' && 'Dinero que pasaste de verdad a la cuenta de la reserva. Lleva la referencia del banco.'}
        {accion.tipo === 'RETIRO' && `Disponible en la reserva: ${formatoPesos(r.saldo)}.`}
      </p>
      <CampoDinero etiqueta="Valor" valor={valor} onCambio={setValor} obligatorio error={errores?.campos.valor} />
      <CampoFecha etiqueta="Fecha" valor={fecha} onCambio={setFecha} obligatorio />
      {accion.tipo === 'TRANSFERENCIA' && (
        <CampoTexto
          etiqueta="Referencia bancaria"
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          obligatorio
          error={errores?.campos.referencia}
        />
      )}
      <CampoTexto
        etiqueta={accion.tipo === 'RETIRO' ? 'Motivo' : 'Descripción'}
        value={descripcion}
        onChange={(e) => setDescripcion(e.target.value)}
      />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <Boton type="submit" cargando={mover.isPending}>
        {TEXTO_ACCION[accion.tipo].boton}
      </Boton>
    </form>
  )
}

function PanelMovimientos({ reserva, empresa, onCerrar }: { reserva: Reserva | null; empresa: CodigoEmpresa; onCerrar: () => void }) {
  const { data, isPending, isError, error, refetch } = useMovimientos(reserva?.id ?? null, empresa)
  const permisos = usePermisosTributario()
  const anular = useAnularMovimiento(empresa)
  const [anulando, setAnulando] = useState<number | null>(null)
  const [motivo, setMotivo] = useState('')
  return (
    <PanelLateral abierto={reserva !== null} titulo="Movimientos" subtitulo={reserva?.nombre} onCerrar={onCerrar}>
      {isError ? (
        <ErrorCarga error={error} que="los movimientos" onReintentar={refetch} />
      ) : isPending ? (
        <CargandoBloque filas={4} />
      ) : data.movimientos.length === 0 ? (
        <p className="text-tinta-suave">Todavía no hay movimientos.</p>
      ) : (
        <ul className="divide-y divide-borde">
          {data.movimientos.map((m) => (
            <li key={m.id} className={`flex items-start justify-between gap-3 py-3 ${m.activo ? '' : 'opacity-60'}`}>
              <span>
                <span className="block font-medium">{NOMBRE_MOVIMIENTO[m.tipo]}</span>
                <span className="block text-sm text-tinta-suave">
                  {formatoFecha(m.fecha)}
                  {m.referencia && ` · Ref. ${m.referencia}`}
                  {m.descripcion && ` · ${m.descripcion}`}
                  {m.registrado_por && ` · ${m.registrado_por}`}
                  {!m.activo && ` · anulado: ${m.motivo_anulacion}`}
                </span>
              </span>
              <span className="text-right">
                <span className={`block tabular-nums ${m.entrada ? 'text-exito' : ''} ${m.activo ? '' : 'line-through'}`}>
                  {m.entrada ? '+' : '−'} {formatoPesos(m.valor)}
                </span>
                {m.activo && !m.es_pago && permisos.anularMovimiento && (
                  <Boton variante="fantasma" tamano="sm" onClick={() => setAnulando(m.id)}>
                    Anular
                  </Boton>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Dialogo
        abierto={anulando !== null}
        titulo="¿Anular este movimiento?"
        textoConfirmar="Anular"
        peligro
        cargando={anular.isPending}
        onCancelar={() => setAnulando(null)}
        onConfirmar={() =>
          anulando !== null &&
          anular.mutate(
            { id: anulando, motivo: motivo.trim() || 'Registro equivocado' },
            {
              onSuccess: () => {
                setAnulando(null)
                setMotivo('')
                notificar('Movimiento anulado.')
              },
              onError: (e) => notificar(erroresDeApi(e).general ?? 'No se pudo anular.', { tono: 'peligro' }),
            },
          )
        }
      >
        <CampoTexto etiqueta="Motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Registro equivocado" />
      </Dialogo>
    </PanelLateral>
  )
}
