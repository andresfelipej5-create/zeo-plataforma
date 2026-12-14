import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoFecha } from '../../components/CampoFecha'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { Casilla } from '../../components/Casilla'
import { Dialogo } from '../../components/Dialogo'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { notificar } from '../../components/notificar'
import { PanelLateral } from '../../components/PanelLateral'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import {
  useAnularPago,
  useCambiarObligacion,
  useDeclarar,
  useEgresosImpuestos,
  useObligacion,
  usePagar,
  usePermisosTributario,
  usePorVerificar,
  useReservas,
  type DatosPago,
} from './api'
import { Cifra, Desglose, EstadoObligacion, PorValidar } from './comunes'
import { isoLocal } from './filtros'
import type { DetalleObligacion } from './types'

type Modo = 'ver' | 'declarar' | 'pagar' | 'ajustar'

/**
 * Detalle de una obligación con su trazabilidad (de dónde sale el estimado, fuente de la fecha) y las acciones:
 * declarar (guarda el cálculo de ese momento), pagar (desde una reserva o enlazando un egreso ya registrado) y ajustar.
 */
export function PanelObligacion({
  id,
  empresa,
  onCerrar,
}: {
  id: number | null
  empresa: CodigoEmpresa
  onCerrar: () => void
}) {
  const { data, isPending, isError, error, refetch } = useObligacion(id, empresa)
  const [modo, setModo] = useState<Modo>('ver')
  const cerrar = () => {
    setModo('ver')
    onCerrar()
  }

  return (
    <PanelLateral
      abierto={id !== null}
      titulo={data?.nombre ?? 'Obligación'}
      subtitulo={data ? <EstadoObligacion o={data} /> : undefined}
      onCerrar={cerrar}
      ancho="amplio"
    >
      {isError ? (
        <ErrorCarga error={error} que="la obligación" onReintentar={refetch} />
      ) : isPending || !data ? (
        <CargandoBloque filas={5} />
      ) : modo === 'declarar' ? (
        <FormDeclarar o={data} empresa={empresa} onListo={() => setModo('ver')} />
      ) : modo === 'pagar' ? (
        <FormPago o={data} empresa={empresa} onListo={() => setModo('ver')} />
      ) : modo === 'ajustar' ? (
        <FormAjuste o={data} empresa={empresa} onListo={() => setModo('ver')} />
      ) : (
        <Detalle o={data} empresa={empresa} setModo={setModo} />
      )}
    </PanelLateral>
  )
}

function Detalle({ o, empresa, setModo }: { o: DetalleObligacion; empresa: CodigoEmpresa; setModo: (m: Modo) => void }) {
  const permisos = usePermisosTributario()
  const porVerificar = usePorVerificar(empresa)
  const anularPago = useAnularPago(empresa)
  const [anulando, setAnulando] = useState<number | null>(null)
  const pagada = o.estado === 'PAGADA'

  return (
    <div className="space-y-5">
      <div className="rounded-lg bg-sutil p-4">
        <div className="flex items-baseline justify-between gap-3 py-1">
          <span className="text-tinta-suave">Periodo</span>
          <span>
            {formatoFecha(o.periodo_inicio)} – {formatoFecha(o.periodo_fin)}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-1">
          <span className="text-tinta-suave">Fecha límite</span>
          <span>{o.fecha_vencimiento ? formatoFecha(o.fecha_vencimiento) : 'Sin fecha oficial'}</span>
        </div>
        <Cifra etiqueta="Estimado por la plataforma" valor={o.estimado} />
        {o.valor_declarado !== null && <Cifra etiqueta="Valor declarado" valor={o.valor_declarado} />}
        <Cifra etiqueta="Pagado" valor={o.pagado} />
        <Cifra etiqueta="Falta pagar" valor={o.saldo} fuerte />
      </div>

      {(o.estimado_por_validar || o.fecha_por_validar) && (
        <div className="space-y-2">
          <PorValidar />
          {o.motivo_estimado && <p className="text-sm text-tinta-suave">{o.motivo_estimado}</p>}
          {o.fecha_por_validar && (
            <p className="text-sm text-tinta-suave">La fecha límite no se ha confirmado con una fuente oficial.</p>
          )}
        </div>
      )}

      {o.detalle_estimado.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">Cómo se calculó</h3>
          <Desglose componentes={o.detalle_estimado} />
        </div>
      )}

      <div className="text-sm text-tinta-suave">
        {o.vencimiento_oficial ? (
          <p>
            Fecha tomada de: {o.vencimiento_oficial.fuente}
            {o.vencimiento_oficial.digitos && ` (NIT terminado en ${o.vencimiento_oficial.digitos})`}.{' '}
            {o.vencimiento_oficial.url && (
              <a className="text-acento underline" href={o.vencimiento_oficial.url} target="_blank" rel="noreferrer">
                Ver fuente
              </a>
            )}
          </p>
        ) : (
          <p>{o.origen === 'MANUAL' ? 'Obligación registrada a mano.' : 'Sin fecha oficial cargada para este periodo.'}</p>
        )}
        {o.calculo_al_declarar && (
          <p className="mt-1">
            Al declarar el {formatoFecha(o.calculo_al_declarar.fecha)} la plataforma estimaba{' '}
            {o.calculo_al_declarar.estimado.valor === null ? 'sin valor' : formatoPesos(o.calculo_al_declarar.estimado.valor)}.
          </p>
        )}
        {Number(o.ajuste) !== 0 && (
          <p className="mt-1">
            Ajuste de {formatoPesos(o.ajuste)}: {o.nota_ajuste}
          </p>
        )}
      </div>

      {o.pagos.length > 0 && (
        <div>
          <h3 className="mb-2 font-semibold">Pagos</h3>
          <ul className="divide-y divide-borde rounded-lg border border-borde">
            {o.pagos.map((p) => (
              <li key={p.id} className={`flex items-center justify-between gap-3 px-3 py-2 ${p.activo ? '' : 'opacity-60'}`}>
                <span>
                  <span className={`block tabular-nums ${p.activo ? 'font-medium' : 'line-through'}`}>
                    {formatoPesos(p.valor)}
                  </span>
                  <span className="block text-sm text-tinta-suave">
                    {formatoFecha(p.fecha)}
                    {p.referencia && ` · ${p.referencia}`}
                    {p.desde_reserva && ' · desde la reserva'}
                    {p.egreso && ' · enlazado a un egreso'}
                    {!p.activo && ' · anulado'}
                  </span>
                </span>
                {p.activo && permisos.anularPago && (
                  <Boton variante="fantasma" tamano="sm" icono="anular" onClick={() => setAnulando(p.id)}>
                    Anular
                  </Boton>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-borde pt-4">
        {!pagada && permisos.declarar && o.estado_registrado !== 'DECLARADA' && (
          <Boton icono="aprobar" onClick={() => setModo('declarar')}>
            Ya la declaré
          </Boton>
        )}
        {!pagada && permisos.pagar && (
          <Boton variante={o.estado_registrado === 'DECLARADA' ? 'principal' : 'secundario'} icono="cartera" onClick={() => setModo('pagar')}>
            Registrar pago
          </Boton>
        )}
        {permisos.declarar && (
          <Boton variante="secundario" icono="editar" onClick={() => setModo('ajustar')}>
            Ajuste o nota
          </Boton>
        )}
        {permisos.declarar && o.estado_registrado !== 'POR_VERIFICAR' && !pagada && (
          <Boton
            variante="fantasma"
            cargando={porVerificar.isPending}
            onClick={() =>
              porVerificar.mutate(o.id, {
                onSuccess: () => notificar('Quedó marcada para que tu contador la verifique.'),
                onError: (e) => notificar(erroresDeApi(e).general ?? 'No se pudo marcar.', { tono: 'peligro' }),
              })
            }
          >
            Que la revise el contador
          </Boton>
        )}
      </div>

      <Dialogo
        abierto={anulando !== null}
        titulo="¿Anular este pago?"
        textoConfirmar="Anular pago"
        peligro
        cargando={anularPago.isPending}
        onCancelar={() => setAnulando(null)}
        onConfirmar={() =>
          anulando !== null &&
          anularPago.mutate(anulando, {
            onSuccess: () => {
              setAnulando(null)
              notificar('Pago anulado. Si salió de una reserva, el dinero volvió a la reserva.')
            },
            onError: (e) => notificar(erroresDeApi(e).general ?? 'No se pudo anular.', { tono: 'peligro' }),
          })
        }
      >
        El pago queda en el historial como anulado y la obligación vuelve a mostrar lo que falta.
      </Dialogo>
    </div>
  )
}

function OrigenPago({
  empresa,
  origen,
  setOrigen,
  reserva,
  setReserva,
  egreso,
  setEgreso,
  setValor,
}: {
  empresa: CodigoEmpresa
  origen: 'nada' | 'reserva' | 'egreso'
  setOrigen: (o: 'nada' | 'reserva' | 'egreso') => void
  reserva: string
  setReserva: (v: string) => void
  egreso: string
  setEgreso: (v: string) => void
  setValor: (v: string) => void
}) {
  const reservas = useReservas(empresa)
  const egresos = useEgresosImpuestos(empresa, origen === 'egreso')
  return (
    <div className="space-y-3">
      <CampoSelect
        etiqueta="¿De dónde salió el dinero?"
        value={origen}
        onChange={(e) => setOrigen(e.target.value as 'nada' | 'reserva' | 'egreso')}
        opciones={[
          { valor: 'nada', etiqueta: 'De la cuenta de siempre' },
          { valor: 'reserva', etiqueta: 'De mi dinero reservado para impuestos' },
          { valor: 'egreso', etiqueta: 'Ya lo registré en Egresos (enlazarlo)' },
        ]}
        ayuda="Si ya anotaste el pago en Egresos, enlázalo para no escribirlo dos veces."
      />
      {origen === 'reserva' && (
        <CampoSelect
          etiqueta="Reserva"
          opcionVacia="Elige una reserva"
          value={reserva}
          onChange={(e) => setReserva(e.target.value)}
          opciones={(reservas.data?.reservas ?? []).map((r) => ({
            valor: String(r.id),
            etiqueta: `${r.nombre} · disponible ${formatoPesos(r.saldo)}`,
          }))}
        />
      )}
      {origen === 'egreso' && (
        <CampoSelect
          etiqueta="Egreso de impuestos"
          opcionVacia={egresos.data?.length === 0 ? 'No hay egresos de impuestos sin enlazar' : 'Elige el egreso'}
          value={egreso}
          onChange={(e) => {
            setEgreso(e.target.value)
            const elegido = egresos.data?.find((x) => String(x.id) === e.target.value)
            if (elegido) setValor(elegido.valor)
          }}
          opciones={(egresos.data ?? []).map((x) => ({
            valor: String(x.id),
            etiqueta: `${formatoFecha(x.fecha)} · ${x.concepto || x.beneficiario} · ${formatoPesos(x.valor)}`,
          }))}
        />
      )}
    </div>
  )
}

function usePago(o: DetalleObligacion) {
  const [valor, setValor] = useState(Number(o.saldo) > 0 ? o.saldo : '')
  const [fecha, setFecha] = useState(() => isoLocal(new Date()))
  const [referencia, setReferencia] = useState('')
  const [origen, setOrigen] = useState<'nada' | 'reserva' | 'egreso'>('nada')
  const [reserva, setReserva] = useState('')
  const [egreso, setEgreso] = useState('')
  const datos = (): DatosPago => ({
    valor,
    fecha,
    referencia,
    reserva: origen === 'reserva' && reserva ? Number(reserva) : null,
    egreso: origen === 'egreso' && egreso ? Number(egreso) : null,
  })
  return { valor, setValor, fecha, setFecha, referencia, setReferencia, origen, setOrigen, reserva, setReserva, egreso, setEgreso, datos }
}

function FormPago({ o, empresa, onListo }: { o: DetalleObligacion; empresa: CodigoEmpresa; onListo: () => void }) {
  const pagar = usePagar(empresa)
  const p = usePago(o)
  const errores = pagar.error ? erroresDeApi(pagar.error) : null
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        pagar.mutate(
          { id: o.id, ...p.datos() },
          {
            onSuccess: () => {
              notificar('Pago registrado.')
              onListo()
            },
          },
        )
      }}
    >
      <p>
        Falta pagar <strong>{formatoPesos(o.saldo)}</strong>.
      </p>
      <OrigenPago empresa={empresa} {...p} />
      <CampoDinero etiqueta="Valor pagado" valor={p.valor} onCambio={p.setValor} obligatorio error={errores?.campos.valor} />
      <CampoFecha etiqueta="Fecha del pago" valor={p.fecha} onCambio={p.setFecha} obligatorio error={errores?.campos.fecha} />
      <CampoTexto
        etiqueta="Referencia"
        value={p.referencia}
        onChange={(e) => p.setReferencia(e.target.value)}
        ayuda="Número del recibo 490 o de la transacción del banco."
      />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={pagar.isPending}>
          Guardar pago
        </Boton>
        <Boton type="button" variante="secundario" onClick={onListo}>
          Volver
        </Boton>
      </div>
    </form>
  )
}

function FormDeclarar({ o, empresa, onListo }: { o: DetalleObligacion; empresa: CodigoEmpresa; onListo: () => void }) {
  const declarar = useDeclarar(empresa)
  const permisos = usePermisosTributario()
  const [valor, setValor] = useState(o.estimado && Number(o.estimado) > 0 ? o.estimado : '')
  const [fecha, setFecha] = useState(() => isoLocal(new Date()))
  const [formulario, setFormulario] = useState('')
  const [pagoYa, setPagoYa] = useState(false)
  const p = usePago(o)
  const errores = declarar.error ? erroresDeApi(declarar.error) : null
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        declarar.mutate(
          {
            id: o.id,
            valor_declarado: valor,
            fecha_presentacion: fecha,
            numero_formulario: formulario,
            pago: pagoYa ? { ...p.datos(), valor: p.valor || valor } : null,
          },
          {
            onSuccess: () => {
              notificar('Declaración registrada. Guardamos también lo que la plataforma estimaba hoy.')
              onListo()
            },
          },
        )
      }}
    >
      <p className="text-tinta-suave">
        Escribe el valor del formulario que presentó tu contador. La plataforma estimaba{' '}
        {o.estimado === null ? 'sin valor' : formatoPesos(o.estimado)}.
      </p>
      <CampoDinero
        etiqueta="Valor declarado (a pagar)"
        valor={valor}
        onCambio={setValor}
        obligatorio
        error={errores?.campos.valor_declarado}
        ayuda="Si la declaración salió en cero o con saldo a favor, escribe 0."
      />
      <CampoFecha etiqueta="Fecha de presentación" valor={fecha} onCambio={setFecha} obligatorio />
      <CampoTexto
        etiqueta="Número del formulario"
        value={formulario}
        onChange={(e) => setFormulario(e.target.value)}
      />
      {permisos.pagar && (
        <Casilla etiqueta="También lo pagué" checked={pagoYa} onChange={(e) => setPagoYa(e.target.checked)} />
      )}
      {pagoYa && (
        <div className="space-y-3 rounded-lg border border-borde p-3">
          <OrigenPago empresa={empresa} {...p} />
          <CampoDinero etiqueta="Valor pagado" valor={p.valor || valor} onCambio={p.setValor} />
          <CampoFecha etiqueta="Fecha del pago" valor={p.fecha} onCambio={p.setFecha} />
          <CampoTexto etiqueta="Referencia" value={p.referencia} onChange={(e) => p.setReferencia(e.target.value)} />
        </div>
      )}
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={declarar.isPending}>
          Guardar
        </Boton>
        <Boton type="button" variante="secundario" onClick={onListo}>
          Volver
        </Boton>
      </div>
    </form>
  )
}

function FormAjuste({ o, empresa, onListo }: { o: DetalleObligacion; empresa: CodigoEmpresa; onListo: () => void }) {
  const cambiar = useCambiarObligacion(empresa)
  const [ajuste, setAjuste] = useState(Number(o.ajuste) !== 0 ? o.ajuste.replace('-', '') : '')
  const [sentido, setSentido] = useState<'sumar' | 'restar'>(o.ajuste.startsWith('-') ? 'restar' : 'sumar')
  const [nota, setNota] = useState(o.nota_ajuste)
  const [notas, setNotas] = useState(o.notas)
  const errores = cambiar.error ? erroresDeApi(cambiar.error) : null
  const valorAjuste = ajuste && Number(ajuste) !== 0 ? `${sentido === 'restar' ? '-' : ''}${ajuste}` : '0'
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        cambiar.mutate(
          { id: o.id, ...(o.impuesto === 'IVA' ? { ajuste: valorAjuste, nota_ajuste: nota } : {}), notas },
          {
            onSuccess: () => {
              notificar('Cambios guardados.')
              onListo()
            },
          },
        )
      }}
    >
      {o.impuesto === 'IVA' && (
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <CampoSelect
            etiqueta="Ajuste"
            value={sentido}
            onChange={(e) => setSentido(e.target.value as 'sumar' | 'restar')}
            opciones={[
              { valor: 'sumar', etiqueta: 'Sumar' },
              { valor: 'restar', etiqueta: 'Restar' },
            ]}
          />
          <CampoDinero
            etiqueta="Valor del ajuste"
            valor={ajuste}
            onCambio={setAjuste}
            error={errores?.campos.ajuste}
            ayuda="Para algo que la plataforma no ve; por ejemplo, restar un saldo a favor del periodo anterior."
          />
        </div>
      )}
      {o.impuesto === 'IVA' && (
        <CampoTexto
          etiqueta="Motivo del ajuste"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
          error={errores?.campos.nota_ajuste}
          obligatorio={Boolean(ajuste && Number(ajuste) !== 0)}
        />
      )}
      <CampoTexto etiqueta="Notas" value={notas} onChange={(e) => setNotas(e.target.value)} />
      {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
      <div className="flex gap-2">
        <Boton type="submit" cargando={cambiar.isPending}>
          Guardar
        </Boton>
        <Boton type="button" variante="secundario" onClick={onListo}>
          Volver
        </Boton>
      </div>
    </form>
  )
}
