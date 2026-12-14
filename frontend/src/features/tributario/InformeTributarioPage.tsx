import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useIva, usePerfil, usePuedeVerTributario, useReglas, useRetenciones, useTablero } from './api'
import { Desglose } from './comunes'
import { isoLocal, textoRango } from './filtros'
import { ESTADO_OBLIGACION, textoVariacion } from './textos'
import { NOMBRE_IMPUESTO } from './types'

const FECHA = /^\d{4}-\d{2}-\d{2}$/

/**
 * Informe del control tributario para imprimir o guardar como PDF (desde el navegador). Lleva la fecha de corte, el
 * rango, el origen de cada cifra y las reglas usadas, y advierte que son estimados.
 */
export function InformeTributarioPage() {
  const [p] = useSearchParams()
  const [hoy] = useState(() => new Date())
  const puedeVer = usePuedeVerTributario()
  const empresa = (p.get('contribuyente') === 'JB' ? 'JB' : 'ZEO') as CodigoEmpresa
  const desde = FECHA.test(p.get('desde') ?? '') ? p.get('desde')! : `${hoy.getFullYear()}-01-01`
  const hasta = FECHA.test(p.get('hasta') ?? '') ? p.get('hasta')! : isoLocal(hoy)
  if (!puedeVer) return <Aviso tono="neutro">No tienes permiso para ver el control tributario.</Aviso>
  return <Informe empresa={empresa} rango={{ desde, hasta }} generado={hoy} />
}

function Informe({ empresa, rango, generado }: { empresa: CodigoEmpresa; rango: { desde: string; hasta: string }; generado: Date }) {
  const tablero = useTablero(empresa, rango)
  const iva = useIva(empresa, rango)
  const ret = useRetenciones(empresa, rango)
  const perfil = usePerfil(empresa)
  const reglas = useReglas(empresa)
  const error = tablero.error ?? iva.error ?? ret.error ?? perfil.error
  if (error) return <ErrorCarga error={error} que="el informe" onReintentar={() => void tablero.refetch()} />
  if (!tablero.data || !iva.data || !ret.data || !perfil.data) return <CargandoBloque filas={8} />
  const t = tablero.data
  const e = perfil.data.empresa
  const pend = t.claves

  return (
    <article className="mx-auto max-w-4xl space-y-6 bg-superficie p-6 text-[15px] print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/impuestos?contribuyente=${empresa}`} className="text-acento underline-offset-4 hover:underline">
          ← Volver al control tributario
        </Link>
        <Boton icono="imprimir" onClick={() => window.print()}>
          Imprimir o guardar PDF
        </Boton>
      </div>

      <header className="border-b border-borde pb-4">
        <h1 className="text-2xl font-semibold">Informe de control tributario</h1>
        <p>
          {e.nombre} · NIT {e.numero_documento || 'sin registrar'}
          {e.digito_verificacion && `-${e.digito_verificacion}`}
        </p>
        <p className="text-tinta-suave">
          Periodo: {textoRango(rango)} · Generado el {formatoFecha(isoLocal(generado))} a las{' '}
          {generado.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}
        </p>
        <p className="mt-2 text-sm">
          Las cifras son estimados calculados con lo registrado en la plataforma (facturas, pagos, compras y egresos). No
          reemplazan la declaración: el valor definitivo lo confirma el contador.
        </p>
      </header>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Resumen a la fecha</h2>
        <table className="w-full text-left">
          <tbody className="divide-y divide-borde">
            <Fila etiqueta="Debes aproximadamente (obligaciones pendientes)" valor={formatoPesos(pend.debo)} />
            <Fila etiqueta="Dinero reservado" valor={formatoPesos(pend.reservado)} />
            <Fila etiqueta="Recomendado reservar" valor={formatoPesos(pend.recomendado)} />
            <Fila etiqueta="Falta por reservar" valor={formatoPesos(pend.diferencia)} />
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Cifras del periodo</h2>
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-borde text-sm text-tinta-suave">
              <th className="py-1 font-medium">Concepto</th>
              <th className="py-1 text-right font-medium">Valor</th>
              <th className="py-1 text-right font-medium">Periodo anterior</th>
              <th className="py-1 text-right font-medium">Variación</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {(
              [
                ['ventas', 'Ventas antes de IVA'],
                ['iva_generado', 'IVA generado'],
                ['iva_recaudado', 'IVA recibido'],
                ['iva_descontable', 'IVA descontable validado'],
                ['iva_estimado', 'IVA estimado por pagar'],
                ['retenciones_recibidas', 'Retenciones a favor'],
                ['retenciones_practicadas', 'Retenciones practicadas'],
              ] as const
            ).map(([k, nombre]) => (
              <tr key={k}>
                <td className="py-1">{nombre}</td>
                <td className="py-1 text-right tabular-nums">{formatoPesos(String(t.indicadores[k].valor))}</td>
                <td className="py-1 text-right tabular-nums">{formatoPesos(t.indicadores[k].anterior ?? null)}</td>
                <td className="py-1 text-right">{textoVariacion(t.indicadores[k].variacion) ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-sm text-tinta-suave">
          Periodo anterior: {textoRango(t.rango_anterior)}. IVA por cobrar hoy: {formatoPesos(iva.data.por_recaudar.iva_pendiente)}.
        </p>
      </section>

      {iva.data.aplica && iva.data.periodos.length > 0 && (
        <section className="break-inside-avoid">
          <h2 className="mb-2 text-lg font-semibold">IVA por periodo legal</h2>
          <div className="space-y-4">
            {iva.data.periodos.map((per) => (
              <div key={per.periodo.inicio} className="break-inside-avoid">
                <h3 className="font-medium">
                  {per.periodo.nombre}
                  {per.por_validar && ' (por validar)'}
                </h3>
                <Desglose componentes={per.componentes} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold">Retenciones</h2>
        <table className="w-full text-left">
          <tbody className="divide-y divide-borde">
            <Fila etiqueta="A favor: retención en la fuente" valor={formatoPesos(ret.data.recibidas.fuente)} />
            <Fila etiqueta="A favor: retención de ICA" valor={formatoPesos(ret.data.recibidas.ica)} />
            <Fila etiqueta="A favor: retención de IVA" valor={formatoPesos(ret.data.recibidas.iva)} />
            <Fila etiqueta={`Sin verificar (${ret.data.recibidas.sin_verificar} pagos)`} valor="" />
            <Fila etiqueta="Practicadas a proveedores" valor={formatoPesos(ret.data.practicadas.total)} />
            <Fila etiqueta="Por pagar a la DIAN" valor={formatoPesos(ret.data.por_pagar)} />
          </tbody>
        </table>
      </section>

      <section className="break-inside-avoid">
        <h2 className="mb-2 text-lg font-semibold">Próximas obligaciones</h2>
        {pend.proximas.length === 0 ? (
          <p>Sin obligaciones pendientes con fecha.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-borde text-sm text-tinta-suave">
                <th className="py-1 font-medium">Obligación</th>
                <th className="py-1 font-medium">Vence</th>
                <th className="py-1 font-medium">Estado</th>
                <th className="py-1 text-right font-medium">Falta pagar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {pend.proximas.map((o) => (
                <tr key={o.id}>
                  <td className="py-1">{o.nombre}</td>
                  <td className="py-1">{o.fecha_vencimiento ? formatoFecha(o.fecha_vencimiento) : '—'}</td>
                  <td className="py-1">{ESTADO_OBLIGACION[o.estado].etiqueta}</td>
                  <td className="py-1 text-right tabular-nums">{formatoPesos(o.saldo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {t.comparativo_obligaciones.length > 0 && (
          <p className="mt-1 text-sm text-tinta-suave">
            Pendiente por impuesto:{' '}
            {t.comparativo_obligaciones.map((c) => `${NOMBRE_IMPUESTO[c.impuesto] ?? c.impuesto} ${formatoPesos(c.saldo)}`).join(' · ')}
          </p>
        )}
      </section>

      {reglas.data && (
        <section className="break-inside-avoid">
          <h2 className="mb-2 text-lg font-semibold">Reglas usadas</h2>
          <ul className="space-y-1 text-sm">
            {reglas.data.reglas.map((r) => (
              <li key={`${r.codigo}-${r.version}`}>
                {r.nombre}: {r.fuente} ({r.estado === 'VERIFICADA' ? 'verificada' : 'por validar'})
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <tr>
      <td className="py-1">{etiqueta}</td>
      <td className="py-1 text-right font-medium tabular-nums">{valor}</td>
    </tr>
  )
}
