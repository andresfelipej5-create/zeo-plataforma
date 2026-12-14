import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Aviso } from '../../components/Aviso'
import { ErrorCarga } from '../../components/ErrorCarga'
import { Boton } from '../../components/Boton'
import { EnlaceVolver } from '../../components/EnlaceVolver'
import { notificar } from '../../components/notificar'
import { CargandoFicha } from '../../components/CargandoFicha'
import { Dialogo } from '../../components/Dialogo'
import { EncabezadoPagina } from '../../components/EncabezadoPagina'
import { Insignia } from '../../components/Insignia'
import { usePermiso } from '../auth/AuthContext'
import { useGuardarProveedor, useProveedor } from './api'
import { ProveedorForm } from './ProveedorForm'
import { PROVEEDOR_VACIO, type DatosProveedor } from './types'

const volver = <EnlaceVolver a="/proveedores" texto="Proveedores" />

/** Crear (/proveedores/nuevo) o ver/editar (/proveedores/:id) un proveedor. */
export function ProveedorFichaPage() {
  const { id } = useParams()
  const esNuevo = id === undefined
  const proveedorId = esNuevo ? null : Number(id)
  const navegar = useNavigate()
  const puedeCrear = usePermiso('terceros.add_proveedor')
  const puedeEditar = usePermiso('terceros.change_proveedor')
  const { data: proveedor, isPending, isError, error: errorCarga, refetch } = useProveedor(proveedorId)
  const guardar = useGuardarProveedor()
  const [confirmando, setConfirmando] = useState(false)

  if (esNuevo && !puedeCrear) return <Aviso tono="peligro">No tienes permiso para crear proveedores.</Aviso>

  if (esNuevo) {
    return (
      <>
        <EncabezadoPagina titulo="Nuevo proveedor" volver={volver} />
        <ProveedorForm
          inicial={PROVEEDOR_VACIO}
          textoBoton="Crear proveedor"
          onGuardar={async (datos) => {
            const creado = await guardar.mutateAsync({ datos })
            navegar(`/proveedores/${creado.id}`, { replace: true })
          }}
        />
      </>
    )
  }

  if (isPending) return <CargandoFicha />
  if (isError || !proveedor) return <ErrorCarga error={errorCarga} que="el proveedor" onReintentar={refetch} />

  const datosIniciales: DatosProveedor = {
    nombre: proveedor.nombre,
    tipo_documento: proveedor.tipo_documento,
    numero_documento: proveedor.numero_documento,
    digito_verificacion: proveedor.digito_verificacion,
    condicion_pago: proveedor.condicion_pago,
    dias_credito: proveedor.dias_credito,
    categorias: proveedor.categorias,
    notas: proveedor.notas,
    activo: proveedor.activo,
  }

  async function cambiarActivo() {
    await guardar.mutateAsync({ id: proveedorId!, datos: { activo: !proveedor!.activo } })
    setConfirmando(false)
  }

  return (
    <>
      <EncabezadoPagina
        titulo={proveedor.nombre}
        volver={volver}
        resumen={proveedor.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
        acciones={
          puedeEditar && (
            <Boton variante={proveedor.activo ? 'fantasma' : 'secundario'} onClick={() => setConfirmando(true)}>
              {proveedor.activo ? 'Desactivar proveedor' : 'Activar proveedor'}
            </Boton>
          )
        }
      />
      <ProveedorForm
        key={proveedor.actualizado_en}
        inicial={datosIniciales}
        soloLectura={!puedeEditar}
        textoBoton="Guardar cambios"
        onGuardar={async (datos) => {
          await guardar.mutateAsync({ id: proveedorId!, datos })
          notificar('Cambios guardados.')
        }}
      />
      <Dialogo
        abierto={confirmando}
        titulo={proveedor.activo ? '¿Desactivar este proveedor?' : '¿Activar este proveedor?'}
        textoConfirmar={proveedor.activo ? 'Sí, desactivar' : 'Sí, activar'}
        peligro={proveedor.activo}
        cargando={guardar.isPending}
        onCancelar={() => setConfirmando(false)}
        onConfirmar={() => void cambiarActivo()}
      >
        {proveedor.activo
          ? `«${proveedor.nombre}» dejará de aparecer al registrar costos. Su historial se conserva y puedes activarlo de nuevo.`
          : `«${proveedor.nombre}» volverá a aparecer al registrar costos.`}
      </Dialogo>
    </>
  )
}
