import { useState } from 'react'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoBloque } from '../../components/Esqueleto'
import { GraficoColumnas } from '../../components/graficos/GraficoColumnas'
import { Pestanas } from '../../components/Pestanas'
import { Tabla, type Columna } from '../../components/Tabla'
import { formatoPesos, formatoPesosCorto } from '../../lib/formato'
import type { CodigoEmpresa } from '../empresa/EmpresaContext'
import { useHistorico } from './api'
import { Seccion } from './comunes'
import type { Rango } from './filtros'
import { textoVariacion } from './textos'
import type { Agrupacion, PeriodoHistorico } from './types'
import { COLOR } from './colores'

const AGRUPACIONES: { valor: Agrupacion; etiqueta: string }[] = [
  { valor: 'mes', etiqueta: 'Mes' },
  { valor: 'bimestre', etiqueta: 'Bimestre' },
  { valor: 'cuatrimestre', etiqueta: 'Cuatrimestre' },
  { valor: 'anio', etiqueta: 'Año' },
]

const CIFRAS: { clave: keyof PeriodoHistorico & keyof PeriodoHistorico['variacion']; titulo: string }[] = [
  { clave: 'ventas', titulo: 'Ventas' },
  { clave: 'iva_generado', titulo: 'IVA generado' },
  { clave: 'iva_descontable', titulo: 'IVA descontable' },
  { clave: 'iva_estimado', titulo: 'IVA estimado' },
  { clave: 'retenciones_recibidas', titulo: 'Retenciones a favor' },
  { clave: 'retenciones_practicadas', titulo: 'Retenciones practicadas' },
  { clave: 'impuestos_pagados', titulo: 'Impuestos pagados' },
  { clave: 'reservado', titulo: 'Reservado al cierre' },
]

/** Histórico: compara periodos (mes, bimestre, cuatrimestre o año) con su variación frente al anterior. */
export function VistaHistorico({ empresa, rango }: { empresa: CodigoEmpresa; rango: Rango }) {
  const [agrupacion, setAgrupacion] = useState<Agrupacion>('mes')
  const { data, isPending, isError, error, refetch, isFetching } = useHistorico(empresa, rango, agrupacion)

  const columnas: Columna<PeriodoHistorico>[] = [
    { clave: 'periodo', titulo: 'Periodo', render: (f) => <span className="font-medium">{f.periodo.nombre}</span> },
    ...CIFRAS.map(
      (c): Columna<PeriodoHistorico> => ({
        clave: c.clave,
        titulo: c.titulo,
        alinear: 'derecha',
        valorOrden: (f) => Number(f[c.clave]),
        render: (f) => {
          const v = textoVariacion(f.variacion[c.clave])
          return (
            <span className="block">
              <span className="block tabular-nums">{formatoPesos(f[c.clave] as string)}</span>
              {v && <span className="block text-sm text-tinta-suave">{v}</span>}
            </span>
          )
        },
      }),
    ),
  ]

  return (
    <div className="space-y-5">
      <Pestanas etiqueta="Agrupar por" variante="filtro" valor={agrupacion} onCambio={setAgrupacion} opciones={AGRUPACIONES} />
      {isError ? (
        <ErrorCarga error={error} que="el histórico" onReintentar={refetch} />
      ) : isPending ? (
        <CargandoBloque filas={6} />
      ) : (
        <div className={`space-y-5 ${isFetching ? 'opacity-80' : ''}`}>
          {data.cambios.length > 0 && (
            <Aviso tono="neutro" titulo="Cambios importantes">
              <ul className="list-disc pl-5">
                {data.cambios.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </Aviso>
          )}
          {data.periodos.length > 1 && (
            <Seccion titulo="IVA generado, descontable y estimado">
              <GraficoColumnas
                titulo="IVA por periodo"
                categorias={data.periodos.map((p) => p.periodo.nombre.slice(0, 3))}
                categoriasLargas={data.periodos.map((p) => p.periodo.nombre)}
                series={[
                  { clave: 'gen', nombre: 'Generado', color: COLOR.generado, valores: data.periodos.map((p) => Number(p.iva_generado)) },
                  { clave: 'desc', nombre: 'Descontable', color: COLOR.descontable, valores: data.periodos.map((p) => Number(p.iva_descontable)) },
                  { clave: 'est', nombre: 'Estimado', color: COLOR.estimado, valores: data.periodos.map((p) => Number(p.iva_estimado)) },
                ]}
                formato={formatoPesos}
                formatoCorto={formatoPesosCorto}
              />
            </Seccion>
          )}
          <Tabla
            titulo="Histórico por periodo"
            filas={data.periodos}
            claveFila={(f) => f.periodo.inicio}
            columnas={columnas}
            vacio="No hay datos en estas fechas."
          />
          <p className="text-sm text-tinta-suave">
            El porcentaje compara cada periodo con el anterior de la tabla. Sin base anterior no se muestra porcentaje.
          </p>
        </div>
      )}
    </div>
  )
}
