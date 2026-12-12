import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoDinero } from '../../components/CampoDinero'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { GraficoColumnas } from '../../components/graficos/GraficoColumnas'
import { Pestanas } from '../../components/Pestanas'
import { Tabla } from '../../components/Tabla'
import { Tarjeta } from '../../components/Tarjeta'
import { formatoFecha, formatoPesos, formatoPesosCorto } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useSimular, type DatosSimulacion } from './api'
import { Seccion } from './comunes'
import { COLOR } from './colores'

const ESCENARIOS: { valor: DatosSimulacion['escenario']; etiqueta: string }[] = [
  { valor: 'conservador', etiqueta: 'Conservador (−10 %)' },
  { valor: 'moderado', etiqueta: 'Moderado (igual)' },
  { valor: 'crecimiento', etiqueta: 'Crecimiento (+15 %)' },
  { valor: 'personalizado', etiqueta: 'Personalizado' },
]

/** Simulador: proyección de IVA y retenciones a 3, 6 o 12 meses. Siempre marcado como proyección. */
export function VistaSimulador({ empresa }: { empresa: CodigoEmpresa }) {
  const simular = useSimular(empresa)
  const [escenario, setEscenario] = useState<DatosSimulacion['escenario']>('moderado')
  const [horizonte, setHorizonte] = useState<'3' | '6' | '12'>('6')
  const [base, setBase] = useState<'3' | '6' | '12'>('6')
  const [crecimiento, setCrecimiento] = useState('')
  const [ventas, setVentas] = useState('')
  const errores = simular.error ? erroresDeApi(simular.error) : null
  const r = simular.data

  const calcular = () =>
    simular.mutate({
      escenario,
      horizonte: Number(horizonte) as 3 | 6 | 12,
      meses_base: Number(base) as 3 | 6 | 12,
      ...(escenario === 'personalizado' ? { crecimiento: crecimiento || '0' } : {}),
      ventas_mensuales: ventas || null,
    })

  return (
    <div className="space-y-5">
      <Aviso tono="alerta" titulo="Esto es una proyección">
        No es una obligación real ni un valor para declarar. Sirve para planear cuánto dinero apartar.
      </Aviso>
      <Seccion titulo="Escenario">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            calcular()
          }}
        >
          <Pestanas etiqueta="Escenario" variante="filtro" valor={escenario} onCambio={setEscenario} opciones={ESCENARIOS} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <CampoSelect
              etiqueta="Proyectar"
              value={horizonte}
              onChange={(e) => setHorizonte(e.target.value as '3' | '6' | '12')}
              opciones={[
                { valor: '3', etiqueta: 'Próximos 3 meses' },
                { valor: '6', etiqueta: 'Próximos 6 meses' },
                { valor: '12', etiqueta: 'Próximos 12 meses' },
              ]}
            />
            <CampoSelect
              etiqueta="Tomar como base"
              value={base}
              onChange={(e) => setBase(e.target.value as '3' | '6' | '12')}
              opciones={[
                { valor: '3', etiqueta: 'Últimos 3 meses' },
                { valor: '6', etiqueta: 'Últimos 6 meses' },
                { valor: '12', etiqueta: 'Últimos 12 meses' },
              ]}
              ayuda="Meses completos ya cerrados: el promedio de ventas y las proporciones salen de ahí."
            />
            {escenario === 'personalizado' && (
              <CampoTexto
                etiqueta="Cambio en ventas (%)"
                inputMode="decimal"
                value={crecimiento}
                onChange={(e) => setCrecimiento(e.target.value.replace(',', '.'))}
                error={errores?.campos.crecimiento}
                placeholder="Ej.: 10 o -5"
              />
            )}
            <CampoDinero
              etiqueta="Ventas mensuales (opcional)"
              valor={ventas}
              onCambio={setVentas}
              ayuda="Si lo dejas vacío, se usa el promedio de tus ventas en los meses base."
            />
          </div>
          {errores?.general && <Aviso tono="peligro">{errores.general}</Aviso>}
          <Boton type="submit" icono="simulador" cargando={simular.isPending}>
            Calcular proyección
          </Boton>
        </form>
      </Seccion>

      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Tarjeta titulo="Ventas proyectadas" valor={formatoPesos(r.totales.ventas)} detalle="Proyección" />
            <Tarjeta titulo="IVA estimado" valor={formatoPesos(r.totales.iva_estimado)} detalle="Proyección" />
            <Tarjeta titulo="Retenciones practicadas" valor={formatoPesos(r.totales.retenciones_practicadas)} detalle="Proyección" />
            <Tarjeta titulo="Para reservar" valor={formatoPesos(r.totales.reservar)} tono="acento" icono="reservas" detalle="Proyección: IVA + retenciones" />
          </div>
          <Seccion titulo="Proyección por mes">
            <GraficoColumnas
              titulo="Proyección de IVA por mes"
              categorias={r.meses.map((m) => m.nombre.slice(0, 3))}
              categoriasLargas={r.meses.map((m) => `${m.nombre} (proyección)`)}
              series={[
                { clave: 'gen', nombre: 'IVA generado', color: COLOR.generado, valores: r.meses.map((m) => Number(m.iva_generado)) },
                { clave: 'est', nombre: 'IVA estimado', color: COLOR.estimado, valores: r.meses.map((m) => Number(m.iva_estimado)) },
              ]}
              formato={formatoPesos}
              formatoCorto={formatoPesosCorto}
            />
            <div className="mt-4">
              <Tabla
                titulo="Proyección"
                filas={r.meses}
                claveFila={(m) => m.mes}
                columnas={[
                  { clave: 'mes', titulo: 'Mes', render: (m) => m.nombre },
                  { clave: 'ven', titulo: 'Ventas', alinear: 'derecha', render: (m) => formatoPesos(m.ventas) },
                  { clave: 'iva', titulo: 'IVA estimado', alinear: 'derecha', render: (m) => formatoPesos(m.iva_estimado) },
                  { clave: 'ret', titulo: 'Retenciones', alinear: 'derecha', render: (m) => formatoPesos(m.retenciones_practicadas) },
                  { clave: 'acu', titulo: 'Reservar acumulado', alinear: 'derecha', render: (m) => formatoPesos(m.reservar_acumulado) },
                ]}
              />
            </div>
          </Seccion>
          <div className="grid gap-4 lg:grid-cols-2">
            <Seccion titulo="Supuestos">
              <p className="mb-2 text-sm text-tinta-suave">
                Base: {formatoFecha(r.base.desde)} a {formatoFecha(r.base.hasta)} · ventas promedio{' '}
                {formatoPesos(r.base.ventas_promedio)}
              </p>
              <ul className="list-disc space-y-1 pl-5">
                {r.hipotesis.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </Seccion>
            <Seccion titulo="Lo que no incluye">
              <ul className="list-disc space-y-1 pl-5">
                {r.limitaciones.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </Seccion>
          </div>
        </>
      )}
    </div>
  )
}
