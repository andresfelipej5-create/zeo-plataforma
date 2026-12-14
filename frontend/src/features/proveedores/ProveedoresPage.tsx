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
import { useCategorias } from '../catalogos/api'
import { OPCIONES_ACTIVO, type FiltroActivo } from '../terceros/documento'
import { useProveedores } from './api'
import { textoCondicion, type Proveedor } from './types'

const COLUMNAS: Columna<Proveedor>[] = [
  { clave: 'nombre', titulo: 'Nombre', render: (p) => <span className="font-medium">{p.nombre}</span> },
  { clave: 'categorias', titulo: 'Presta', render: (p) => p.categorias_nombres.join(', ') || '—' },
  { clave: 'condicion', titulo: 'Cómo se le paga', render: (p) => textoCondicion(p.condicion_pago) },
  {
    clave: 'dias_credito',
    titulo: 'Días de crédito',
    alinear: 'derecha',
    render: (p) => (p.dias_credito === null ? '—' : p.dias_credito),
  },
  {
    clave: 'activo',
    titulo: 'Estado',
    render: (p) => (p.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia>Inactivo</Insignia>),
  },
]

export function ProveedoresPage() {
  const navegar = useNavigate()
  const puedeCrear = usePermiso('terceros.add_proveedor')
  const { data: categorias = [] } = useCategorias()
  const [busqueda, setBusqueda] = useState('')
  const [activo, setActivo] = useState<FiltroActivo>('true')
  const [categoria, setCategoria] = useState('')
  const [pagina, setPagina] = useState(1)
  const search = useDebounce(busqueda.trim())
  const {
    data,
    isPending,
    isError,
    error: errorCarga,
    refetch,
  } = useProveedores({
    search,
    activo,
    categorias: categoria ? Number(categoria) : '',
    page: pagina,
  })

  return (
    <>
      <EncabezadoPagina
        titulo="Proveedores"
        descripcion="Personas y empresas que prestan asistencia, equipos, transporte y otros servicios."
        acciones={
          puedeCrear && (
            <Boton onClick={() => navegar('/proveedores/nuevo')} icono="mas">
              Nuevo proveedor
            </Boton>
          )
        }
      />
      <BarraFiltros
        className="grid gap-3 sm:grid-cols-[1fr_12rem_12rem]"
        activos={[busqueda.trim(), activo !== 'true', categoria].filter(Boolean).length}
      >
        <CampoTexto
          etiqueta="Buscar"
          type="search"
          placeholder="Nombre o documento"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.target.value)
            setPagina(1)
          }}
        />
        <CampoSelect
          etiqueta="Presta"
          opcionVacia="Todo"
          opciones={categorias.map((c) => ({ valor: String(c.id), etiqueta: c.nombre }))}
          value={categoria}
          onChange={(e) => {
            setCategoria(e.target.value)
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
        <ErrorCarga error={errorCarga} que="los proveedores" onReintentar={refetch} />
      ) : (
        <>
          <Tabla
            titulo="Proveedores"
            columnas={COLUMNAS}
            filas={data?.results ?? []}
            claveFila={(p) => p.id}
            cargando={isPending}
            onFilaClick={(p) => navegar(`/proveedores/${p.id}`)}
            vacio={search ? `No hay proveedores que coincidan con «${search}».` : 'Todavía no hay proveedores.'}
          />
          <Paginador pagina={pagina} total={data?.count ?? 0} onCambio={setPagina} />
        </>
      )}
    </>
  )
}
