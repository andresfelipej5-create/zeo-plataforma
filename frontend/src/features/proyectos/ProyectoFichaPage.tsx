import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { CargandoFicha } from '../../components/CargandoFicha'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { EnlaceVolver } from '../../components/EnlaceVolver'
import { notificar } from '../../components/notificar'
import { Insignia } from '../../components/Insignia'
import { formatoFecha, formatoPesos } from '../../lib/formato'
import { usePermiso } from '../auth/AuthContext'
import { CostosProyecto } from '../costos/CostosProyecto'
import { useEmpresa } from '../empresa/EmpresaContext'
import { FacturasProyecto } from '../facturacion/FacturasProyecto'
import { RentabilidadProyecto } from '../rentabilidad/RentabilidadProyecto'
import { AccionesEstado } from './AccionesEstado'
import { useGuardarProyecto, useProyecto } from './api'
import { ProgramacionProyecto } from './ProgramacionProyecto'
import { ProyectoForm } from './ProyectoForm'
import { ESTADOS_PROYECTO, textoMes, type DatosProyecto, type Proyecto } from './types'

const volver = <EnlaceVolver a="/proyectos" texto="Proyectos" />

function datosDe(p: Proyecto): DatosProyecto {
  return {
    empresa: p.empresa,
    cliente: p.cliente,
    referencia: p.referencia,
    descripcion: p.descripcion,
    fecha_inicio: p.fecha_inicio ?? '',
    fecha_fin: p.fecha_fin ?? '',
    anio: String(p.anio),
    mes: String(p.mes),
    notas: p.notas,
    desglose: p.desglose,
  }
}

/** Crear (/proyectos/nuevo) o ver/editar (/proyectos/:id) un proyecto con su programación. */
export function ProyectoFichaPage() {
  const { id } = useParams()
  const [parametros] = useSearchParams()
  const esNuevo = id === undefined
  const proyectoId = esNuevo ? null : Number(id)
  const navegar = useNavigate()
  const { empresa } = useEmpresa()
  const puedeCrear = usePermiso('proyectos.add_proyecto')
  const puedeEditar = usePermiso('proyectos.change_proyecto')
  const puedeAgendar = usePermiso('proyectos.add_programacion')
  const puedeQuitar = usePermiso('proyectos.change_programacion')
  const { data: proyecto, isPending, isError, error: errorCarga, refetch } = useProyecto(proyectoId)
  const guardar = useGuardarProyecto()
  const [nuevo] = useState<DatosProyecto>(() => {
    const hoy = new Date()
    return {
      empresa: empresa === 'AMBAS' ? 'ZEO' : empresa,
      cliente: null,
      referencia: '',
      descripcion: '',
      fecha_inicio: '',
      fecha_fin: '',
      anio: String(hoy.getFullYear()),
      mes: String(hoy.getMonth() + 1),
      notas: '',
      desglose: [],
    }
  })

  if (esNuevo) {
    if (!puedeCrear) return <Aviso tono="peligro">No tiene permiso para crear proyectos.</Aviso>
    return (
      <>
        <EncabezadoPagina
          titulo="Nuevo proyecto"
          volver={volver}
          descripcion="Normalmente los proyectos se crean solos al aprobar una cotización. Use esto para un trabajo sin cotización."
        />
        <ProyectoForm
          esNuevo
          inicial={nuevo}
          textoBoton="Crear proyecto"
          onGuardar={async (cuerpo) => {
            const creado = await guardar.mutateAsync({ cuerpo })
            navegar(`/proyectos/${creado.id}?creado=1`, { replace: true })
          }}
        />
      </>
    )
  }

  if (isPending) return <CargandoFicha />
  if (isError || !proyecto) return <ErrorCarga error={errorCarga} que="el proyecto" onReintentar={refetch} />

  const estado = ESTADOS_PROYECTO[proyecto.estado]
  const cotizacion = proyecto.cotizacion ? { id: proyecto.cotizacion, numero: proyecto.cotizacion_numero } : null
  const recienCreado = parametros.get('creado') === '1'

  return (
    <>
      <EncabezadoPagina
        titulo={[proyecto.cliente_nombre, proyecto.referencia].filter(Boolean).join(' · ')}
        volver={volver}
        descripcion={
          <span className="flex flex-wrap items-center gap-2">
            <Insignia tono={estado.tono}>{estado.etiqueta}</Insignia>
            <span>
              {proyecto.empresa === 'ZEO' ? 'ZËO' : 'JB'} · {textoMes(proyecto.anio, proyecto.mes)}
              {proyecto.fecha_inicio ? ` · desde el ${formatoFecha(proyecto.fecha_inicio)}` : ''} ·{' '}
              {formatoPesos(proyecto.valor_neto)} antes de IVA
            </span>
          </span>
        }
      />
      {puedeEditar && (
        <div className="mb-4">
          <AccionesEstado
            key={proyecto.estado}
            proyecto={{
              id: proyecto.id,
              estado: proyecto.estado,
              nombre: [proyecto.cliente_nombre, proyecto.referencia].filter(Boolean).join(' · '),
            }}
            onListo={(m) => notificar(m)}
          />
        </div>
      )}
      {recienCreado && (
        <div className="mb-4">
          <Aviso tono="exito">Proyecto creado. Ahora puede agendar sus días abajo.</Aviso>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_26rem] xl:items-start">
        <ProyectoForm
          key={proyecto.actualizado_en}
          esNuevo={false}
          inicial={datosDe(proyecto)}
          clienteNombre={proyecto.cliente_nombre}
          cotizacion={cotizacion}
          valorGuardado={proyecto.valor_neto}
          soloLectura={!puedeEditar}
          textoBoton="Guardar cambios"
          onGuardar={async (cuerpo) => {
            await guardar.mutateAsync({ id: proyecto.id, cuerpo })
            notificar('Cambios guardados.')
          }}
        />
        <div className="space-y-6">
          <ProgramacionProyecto
            key={proyecto.id}
            proyecto={proyecto}
            puedeAgendar={puedeAgendar}
            puedeQuitar={puedeQuitar}
          />
          <RentabilidadProyecto key={proyecto.actualizado_en} proyectoId={proyecto.id} />
          <CostosProyecto proyecto={proyecto} />
          <FacturasProyecto proyecto={proyecto} />
        </div>
      </div>
    </>
  )
}
