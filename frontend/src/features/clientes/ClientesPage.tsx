import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ErrorCarga } from '../../components/ErrorCarga'
import { BarraFiltros } from '../../components/BarraFiltros'
import { Boton } from '../../components/Boton'
import { CampoSelect } from '../../components/CampoSelect'
import { CampoTexto } from '../../components/CampoTexto'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Insignia } from '../../components/Insignia'
import { Paginador } from '../../components/Paginador'
import { Tabla, type Columna } from '../../components/Tabla'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { OPCIONES_ACTIVO, textoDocumento, type FiltroActivo } from '../terceros/documento'
import { useClientes } from './api'
import type { Cliente } from './types'

const COLUMNAS: Columna<Cliente>[] = [
  { clave: 'nombre', titulo: 'Nombre', render: (c) => <span className="font-medium">{c.nombre}</span> },
  { clave: 'documento', titulo: 'Documento', render: textoDocumento },
  {
    clave: 'dias_pago',
    titulo: 'Plazo de pago',
    alinear: 'derecha',
    render: (c) => (c.dias_pago === null ? '—' : `${c.dias_pago} días`),
  },
  { clave: 'telefono', titulo: 'Teléfono', render: (c) => c.telefono || '—' },
  {
    clave: 'activo',
    titulo: 'Estado',
    render: (c) => (c.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia>Inactivo</Insignia>),
  },
]

export function ClientesPage() {
  const navegar = useNavigate()
  const puedeCrear = usePermiso('terceros.add_cliente')
  const [busqueda, setBusqueda] = useState('')
  const [activo, setActivo] = useState<FiltroActivo>('true')
  const [pagina, setPagina] = useState(1)
  const search = useDebounce(busqueda.trim())
  const { data, isPending, isError, error: errorCarga, refetch } = useClientes({ search, activo, page: pagina })

  return (
    <>
      <EncabezadoPagina
        titulo="Clientes"
        descripcion="Agencias, productoras y marcas a las que se les cotiza y factura."
        acciones={
          puedeCrear && (
            <Boton icono="mas" onClick={() => navegar('/clientes/nuevo')}>
              Nuevo cliente
            </Boton>
          )
        }
      />
      <BarraFiltros
        className="grid gap-3 sm:grid-cols-[1fr_12rem]"
        activos={[busqueda.trim(), activo !== 'true'].filter(Boolean).length}
      >
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Nombre, razón social o documento"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value)
            setPagina(1)
          }}
        />
        <CampoSelect
          etiqueta="Mostrar"
          opciones={OPCIONES_ACTIVO}
          value={activo}
          onChange={(e) => {
            setActivo(e.target.value as FiltroActivo)
            setPagina(1)
          }}
        />
      </BarraFiltros>
      {isError ? (
        <ErrorCarga error={errorCarga} que="los clientes" onReintentar={refetch} />
      ) : (
        <>
          <Tabla
            titulo="Clientes"
            columnas={COLUMNAS}
            filas={data?.results ?? []}
            claveFila={(c) => c.id}
            cargando={isPending}
            onFilaClick={(c) => navegar(`/clientes/${c.id}`)}
            vacio={search ? `No hay clientes que coincidan con «${search}».` : 'Todavía no hay clientes.'}
          />
          <Paginador pagina={pagina} total={data?.count ?? 0} onCambio={setPagina} />
        </>
      )}
    </>
  )
}
