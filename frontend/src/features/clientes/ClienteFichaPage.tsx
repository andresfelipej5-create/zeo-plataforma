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
import { useCliente, useGuardarCliente } from './api'
import { ClienteForm } from './ClienteForm'
import { ContactosCliente } from './ContactosCliente'
import { CLIENTE_VACIO, type DatosCliente } from './types'

const volver = <EnlaceVolver a="/clientes" texto="Clientes" />

/** Crear (/clientes/nuevo) o ver/editar (/clientes/:id) un cliente, con sus contactos. */
export function ClienteFichaPage() {
  const { id } = useParams()
  const esNuevo = id === undefined
  const clienteId = esNuevo ? null : Number(id)
  const navegar = useNavigate()
  const puedeCrear = usePermiso('terceros.add_cliente')
  const puedeEditar = usePermiso('terceros.change_cliente')
  const puedeEditarContactos = usePermiso('terceros.change_contactocliente')
  const puedeVerCotizaciones = usePermiso('cotizaciones.view_cotizacion')
  const puedeCotizar = usePermiso('cotizaciones.add_cotizacion')
  const { data: cliente, isPending, isError, error: errorCarga, refetch } = useCliente(clienteId)
  const guardar = useGuardarCliente()
  const [confirmando, setConfirmando] = useState(false)

  if (esNuevo && !puedeCrear) return <Aviso tono="peligro">No tienes permiso para crear clientes.</Aviso>

  if (esNuevo) {
    return (
      <>
        <EncabezadoPagina titulo="Nuevo cliente" volver={volver} />
        <ClienteForm
          inicial={CLIENTE_VACIO}
          textoBoton="Crear cliente"
          onGuardar={async (datos) => {
            const creado = await guardar.mutateAsync({ datos })
            navegar(`/clientes/${creado.id}`, { replace: true })
          }}
        />
      </>
    )
  }

  if (isPending) return <CargandoFicha />
  if (isError || !cliente) return <ErrorCarga error={errorCarga} que="el cliente" onReintentar={refetch} />

  const datosIniciales: DatosCliente = {
    nombre: cliente.nombre,
    razon_social: cliente.razon_social,
    tipo_documento: cliente.tipo_documento,
    numero_documento: cliente.numero_documento,
    digito_verificacion: cliente.digito_verificacion,
    dias_pago: cliente.dias_pago,
    email: cliente.email,
    telefono: cliente.telefono,
    notas: cliente.notas,
    activo: cliente.activo,
  }

  async function cambiarActivo() {
    await guardar.mutateAsync({ id: clienteId!, datos: { activo: !cliente!.activo } })
    setConfirmando(false)
  }

  return (
    <>
      <EncabezadoPagina
        titulo={cliente.nombre}
        volver={volver}
        resumen={cliente.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
        acciones={
          <>
            {puedeEditar && (
              <Boton variante={cliente.activo ? 'fantasma' : 'secundario'} onClick={() => setConfirmando(true)}>
                {cliente.activo ? 'Desactivar cliente' : 'Activar cliente'}
              </Boton>
            )}
            {puedeVerCotizaciones && (
              <Boton variante="secundario" onClick={() => navegar(`/cotizaciones?cliente=${cliente.id}`)}>
                Ver sus cotizaciones
              </Boton>
            )}
            {puedeCotizar && cliente.activo && (
              <Boton onClick={() => navegar(`/cotizaciones/nueva?cliente=${cliente.id}`)}>Nueva cotización</Boton>
            )}
          </>
        }
      />
      <ClienteForm
        key={cliente.actualizado_en}
        inicial={datosIniciales}
        soloLectura={!puedeEditar}
        textoBoton="Guardar cambios"
        onGuardar={async (datos) => {
          await guardar.mutateAsync({ id: clienteId!, datos })
          notificar('Cambios guardados.')
        }}
      />
      <ContactosCliente clienteId={cliente.id} contactos={cliente.contactos} puedeEditar={puedeEditarContactos} />
      <Dialogo
        abierto={confirmando}
        titulo={cliente.activo ? '¿Desactivar este cliente?' : '¿Activar este cliente?'}
        textoConfirmar={cliente.activo ? 'Sí, desactivar' : 'Sí, activar'}
        peligro={cliente.activo}
        cargando={guardar.isPending}
        onCancelar={() => setConfirmando(false)}
        onConfirmar={() => void cambiarActivo()}
      >
        {cliente.activo
          ? `«${cliente.nombre}» dejará de aparecer al crear cotizaciones. Su historial se conserva y puedes activarlo de nuevo.`
          : `«${cliente.nombre}» volverá a aparecer al crear cotizaciones.`}
      </Dialogo>
    </>
  )
}
