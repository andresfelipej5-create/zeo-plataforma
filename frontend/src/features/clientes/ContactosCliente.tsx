import { useState, type FormEvent } from 'react'
import { erroresDeApi, type ErroresFormulario } from '../../api/tipos'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Insignia } from '../../components/Insignia'
import { Tabla, type Columna } from '../../components/Tabla'
import { useGuardarContacto } from './api'
import type { Contacto } from './types'

const VACIO = { nombre: '', cargo: '', email: '', telefono: '' }
const SIN_ERRORES: ErroresFormulario = { campos: {}, general: null }

interface Props {
  clienteId: number
  contactos: Contacto[]
  puedeEditar: boolean
}

/** Personas de contacto del cliente: lista + agregar + desactivar/activar. */
export function ContactosCliente({ clienteId, contactos, puedeEditar }: Props) {
  const guardar = useGuardarContacto()
  const [nuevo, setNuevo] = useState(VACIO)
  const [abierto, setAbierto] = useState(false)
  const [errores, setErrores] = useState<ErroresFormulario>(SIN_ERRORES)

  async function agregar(evento: FormEvent) {
    evento.preventDefault()
    setErrores(SIN_ERRORES)
    try {
      await guardar.mutateAsync({ datos: { ...nuevo, cliente: clienteId } })
      setNuevo(VACIO)
      setAbierto(false)
    } catch (error) {
      setErrores(erroresDeApi(error))
    }
  }

  const columnas: Columna<Contacto>[] = [
    { clave: 'nombre', titulo: 'Nombre', render: (c) => <span className="font-medium">{c.nombre}</span> },
    { clave: 'cargo', titulo: 'Cargo', render: (c) => c.cargo || '—' },
    { clave: 'email', titulo: 'Correo', render: (c) => c.email || '—' },
    { clave: 'telefono', titulo: 'Teléfono', render: (c) => c.telefono || '—' },
    {
      clave: 'estado',
      titulo: 'Estado',
      // El estado siempre a la vista; el cambio, como acción aparte al lado (antes la columna «Estado» solo decía
      // «Desactivar» y no se sabía si el contacto estaba activo).
      render: (c) => (
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          {c.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia>Inactivo</Insignia>}
          {puedeEditar && (
            <Boton
              variante="enlace"
              onClick={() => guardar.mutate({ id: c.id, datos: { activo: !c.activo } })}
              aria-label={`${c.activo ? 'Desactivar' : 'Activar'} a ${c.nombre}`}
            >
              {c.activo ? 'Desactivar' : 'Activar'}
            </Boton>
          )}
        </span>
      ),
    },
  ]

  return (
    <section className="mt-10 max-w-4xl">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-semibold">Contactos</h2>
        {puedeEditar && !abierto && (
          <Boton variante="secundario" onClick={() => setAbierto(true)}>
            Agregar contacto
          </Boton>
        )}
      </div>

      {abierto && (
        <form onSubmit={agregar} className="mb-4 space-y-4 rounded-xl border border-borde bg-superficie p-5" noValidate>
          {errores.general && <Aviso tono="peligro">{errores.general}</Aviso>}
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoTexto
              etiqueta="Nombre del contacto"
              obligatorio
              value={nuevo.nombre}
              onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })}
              error={errores.campos.nombre}
            />
            <CampoTexto
              etiqueta="Cargo"
              value={nuevo.cargo}
              onChange={(e) => setNuevo({ ...nuevo, cargo: e.target.value })}
              error={errores.campos.cargo}
            />
            <CampoTexto
              etiqueta="Correo del contacto"
              type="email"
              value={nuevo.email}
              onChange={(e) => setNuevo({ ...nuevo, email: e.target.value })}
              error={errores.campos.email}
            />
            <CampoTexto
              etiqueta="Teléfono del contacto"
              type="tel"
              value={nuevo.telefono}
              onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })}
              error={errores.campos.telefono}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Boton variante="secundario" onClick={() => setAbierto(false)}>
              Cancelar
            </Boton>
            <Boton type="submit" cargando={guardar.isPending}>
              Guardar contacto
            </Boton>
          </div>
        </form>
      )}

      <Tabla
        titulo="Contactos del cliente"
        columnas={columnas}
        filas={contactos}
        claveFila={(c) => c.id}
        vacio="Este cliente no tiene contactos."
      />
    </section>
  )
}
