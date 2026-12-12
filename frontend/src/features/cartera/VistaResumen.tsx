import { ErrorCarga } from '../../components/ErrorCarga'
import { Ayuda } from '../../components/Ayuda'
import { BarrasHorizontales } from '../../components/graficos/BarrasHorizontales'
import { GraficoColumnas } from '../../components/graficos/GraficoColumnas'
import { CargandoBloque } from '../../components/Esqueleto'
import { Icono, type NombreIcono } from '../../components/Icono'
import { Tarjeta } from '../../components/Tarjeta'
import { aCentavos, signoDecimal } from '../../lib/dinero'
import { formatoMesCorto, formatoPesos, formatoPesosCorto } from '../../lib/formato'
import { useEmpresa } from '../empresa/EmpresaContext'
import { NOMBRES_MES } from '../proyectos/types'
import { useResumenCartera } from './api'
import type { FiltrosCartera } from './filtros'
import { fraseResumen } from './frases'
import { COLOR_LADO, type Alerta, type Lado, type Tercero } from './types'

interface Props {
  filtros: FiltrosCartera
  /** Llevar a un lado con filtros (drill-down desde una alerta o el ranking). */
  ir: (lado: Lado, filtros: Record<string, string | number | null>) => void
}

const ICONO: Record<Alerta['nivel'], { nombre: NombreIcono; color: string }> = {
  peligro: { nombre: 'peligro', color: 'text-peligro' },
  alerta: { nombre: 'reloj', color: 'text-alerta' },
  info: { nombre: 'info', color: 'text-acento' },
}
/** «1 cliente», «2 clientes». */
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

const BORDE: Record<Alerta['nivel'], string> = {
  peligro: 'border-l-peligro',
  alerta: 'border-l-alerta',
  info: 'border-l-acento',
}

/** Panorama: lo que le deben, lo que debe, el neto, lo que viene, alertas, entradas y salidas por mes y rankings. */
export function VistaResumen({ filtros, ir }: Props) {
  const { empresa } = useEmpresa()
  const { data, isPending, isError, error: errorCarga, refetch, isFetching } = useResumenCartera(empresa, filtros)

  if (isError) return <ErrorCarga error={errorCarga} que="el resumen" onReintentar={refetch} />
  if (isPending) return <CargandoBloque filas={6} />

  const cobrar = data.cobrar.totales
  const pagar = data.pagar.totales
  const neto = data.neto
  const p = data.proyeccion

  const ranking = (lado: Lado, filas: Tercero[]) =>
    filas.slice(0, 5).map((x) => ({
      clave: x.tercero,
      etiqueta: x.nombre,
      valor: Number(x.saldo),
      texto: formatoPesos(x.saldo),
      color: COLOR_LADO[lado],
      detalle:
        aCentavos(x.vencido) > 0n
          ? `${formatoPesos(x.vencido)} vencido${x.dias_max ? ` · hasta ${x.dias_max} días` : ''}`
          : `${x.documentos} ${lado === 'COBRAR' ? (x.documentos === 1 ? 'factura' : 'facturas') : x.documentos === 1 ? 'cuenta' : 'cuentas'} al día`,
    }))

  return (
    <div className={`space-y-6 ${isFetching ? 'opacity-80' : ''}`}>
      <p className="max-w-3xl text-lg" aria-live="polite">
        {fraseResumen(data)}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2">
        <Tarjeta
          titulo="Le deben (por cobrar)"
          valor={formatoPesos(cobrar.saldo)}
          tono="acento"
          detalle={
            aCentavos(cobrar.vencido) > 0n
              ? `${formatoPesos(cobrar.vencido)} vencido · ${cuantos(cobrar.terceros, 'cliente', 'clientes')}`
              : `${cuantos(cobrar.cantidad, 'factura', 'facturas')} · nada vencido`
          }
        />
        <Tarjeta
          titulo="Usted debe (por pagar)"
          valor={formatoPesos(pagar.saldo)}
          tono={aCentavos(pagar.vencido) > 0n ? 'peligro' : 'neutro'}
          detalle={
            aCentavos(pagar.vencido) > 0n
              ? `${formatoPesos(pagar.vencido)} vencido · ${cuantos(pagar.terceros, 'proveedor', 'proveedores')}`
              : `${cuantos(pagar.terceros, 'proveedor', 'proveedores')} · nada vencido`
          }
        />
        <Tarjeta
          titulo="Diferencia"
          valor={formatoPesos(neto)}
          tono={signoDecimal(neto) >= 0 ? 'exito' : 'alerta'}
          detalle={
            signoDecimal(neto) > 0
              ? 'Le deben más de lo que usted debe.'
              : signoDecimal(neto) < 0
                ? 'Usted debe más de lo que le deben.'
                : 'Lo que le deben y lo que usted debe son iguales.'
          }
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Entradas y salidas">
          <GraficoColumnas
            titulo="Dinero que entró y salió, por mes"
            categorias={data.flujo.map((m) => formatoMesCorto(m.mes))}
            categoriasLargas={data.flujo.map((m) => `${NOMBRES_MES[Number(m.mes.slice(5, 7)) - 1]} ${m.mes.slice(0, 4)}`)}
            series={[
              { clave: 'recaudado', nombre: 'Entró', color: COLOR_LADO.COBRAR, valores: data.flujo.map((m) => Number(m.recaudado)) },
              {
                clave: 'salio',
                nombre: 'Salió',
                color: COLOR_LADO.PAGAR,
                valores: data.flujo.map((m) => Number(m.pagado) + Number(m.egresos ?? 0)),
              },
            ]}
            extraTabla={[
              { nombre: 'Salió a proveedores de trabajos', valores: data.flujo.map((m) => Number(m.pagado)) },
              { nombre: 'Salió por egresos de la empresa', valores: data.flujo.map((m) => Number(m.egresos ?? 0)) },
              { nombre: 'Facturado', valores: data.flujo.map((m) => Number(m.facturado)) },
              { nombre: 'Costos del mes', valores: data.flujo.map((m) => Number(m.costos)) },
            ]}
            formato={formatoPesos}
            formatoCorto={formatoPesosCorto}
            ayuda="«Entró» es el dinero que pagaron los clientes (no lo facturado). «Salió» suma los pagos a proveedores de los trabajos y los egresos de la empresa (impuestos, nómina, arriendo…). El detalle está en la tabla."
          />
        </section>

        <section className="space-y-3 rounded-xl border border-borde bg-superficie p-5" aria-label="Alertas">
          <h2 className="font-semibold">Para tener en cuenta</h2>
          <div className="rounded-lg bg-fondo p-3 text-sm">
            <p className="font-medium">Próximos {p.dias} días</p>
            <p>
              Debería entrar <strong className="tabular-nums">{formatoPesos(p.entra)}</strong> y salir{' '}
              <strong className="tabular-nums">{formatoPesos(p.sale)}</strong>.
            </p>
          </div>
          {data.alertas.length === 0 ? (
            <p className="text-tinta-suave">Todo está al día. No hay nada urgente.</p>
          ) : (
            <ul className="space-y-2">
              {data.alertas.map((a) => (
                <li key={a.texto}>
                  <button
                    type="button"
                    disabled={a.lado === 'AMBOS'}
                    onClick={() => a.lado !== 'AMBOS' && ir(a.lado, { estado: a.filtro.estado ?? null, rango: a.filtro.rango ?? null })}
                    className={`flex w-full items-start gap-3 rounded-lg border border-l-4 border-borde p-3 text-left hover:bg-sutil disabled:cursor-default disabled:hover:bg-transparent ${BORDE[a.nivel]}`}
                  >
                    <Icono nombre={ICONO[a.nivel].nombre} className={`mt-0.5 size-5 shrink-0 ${ICONO[a.nivel].color}`} />
                    <span className="flex-1">
                      <span className="block">{a.texto}</span>
                      <span className="text-sm text-tinta-suave tabular-nums">{formatoPesos(a.valor)}</span>
                    </span>
                    {a.lado !== 'AMBOS' && <Icono nombre="ir" className="mt-0.5 size-4 shrink-0 text-acento" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Clientes que más deben">
          <div className="mb-3 flex items-center gap-1">
            <h2 className="font-semibold">Los clientes que más deben</h2>
            <Ayuda sobre="Los clientes que más deben">Toque uno para ver sus facturas.</Ayuda>
          </div>
          <BarrasHorizontales
            titulo="Clientes que más deben"
            vacio="Ningún cliente debe nada."
            filas={ranking('COBRAR', data.cobrar.top)}
            onElegir={(x) => ir('COBRAR', { tercero: x.clave, tercero_nombre: x.etiqueta })}
          />
        </section>
        <section className="rounded-xl border border-borde bg-superficie p-5" aria-label="Proveedores a los que más se les debe">
          <div className="mb-3 flex items-center gap-1">
            <h2 className="font-semibold">A quién se le debe más</h2>
            <Ayuda sobre="A quién se le debe más">Toque uno para ver lo que se le debe y pagarle.</Ayuda>
          </div>
          <BarrasHorizontales
            titulo="Proveedores a los que más se les debe"
            vacio="No se le debe nada a ningún proveedor."
            filas={ranking('PAGAR', data.pagar.top)}
            onElegir={(x) => ir('PAGAR', { tercero: x.clave, tercero_nombre: x.etiqueta })}
          />
        </section>
      </div>
    </div>
  )
}
