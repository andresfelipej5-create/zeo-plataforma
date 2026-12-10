import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { useClientes, useGuardarCliente } from '../clientes/api'
import { textoDocumento } from '../terceros/documento'

interface Props {
  valor: number | null
  etiquetaValor?: string
  onCambio: (id: number | null, nombre: string) => void
  error?: string | null
  disabled?: boolean
}

/** Busca clientes activos en el servidor y permite crear uno nuevo con solo el nombre. */
export function SelectorCliente({ valor, etiquetaValor, onCambio, error, disabled }: Props) {
  const [texto, setTexto] = useState('')
  const search = useDebounce(texto.trim())
  const { data, isFetching } = useClientes({ search, activo: 'true' })
  const crearCliente = useGuardarCliente()
  const puedeCrear = usePermiso('terceros.add_cliente')
  const [errorCrear, setErrorCrear] = useState<string | null>(null)

  const opciones = (data?.results ?? []).map((c) => ({
    valor: c.id,
    etiqueta: c.nombre,
    detalle: c.numero_documento ? textoDocumento(c) : undefined,
  }))

  return (
    <SelectorBuscable
      etiqueta="Cliente"
      obligatorio
      opciones={opciones}
      valor={valor}
      etiquetaValor={etiquetaValor}
      cargando={isFetching}
      disabled={disabled}
      error={errorCrear ?? error}
      onBuscar={setTexto}
      onCambio={(v, opcion) => {
        setErrorCrear(null)
        onCambio(v === null ? null : Number(v), opcion?.etiqueta ?? '')
      }}
      onCrear={
        puedeCrear
          ? async (nombre) => {
              setErrorCrear(null)
              try {
                const nuevo = await crearCliente.mutateAsync({ datos: { nombre } })
                onCambio(nuevo.id, nuevo.nombre)
              } catch (e) {
                const errores = erroresDeApi(e)
                setErrorCrear(errores.campos.nombre ?? errores.general)
              }
            }
          : undefined
      }
    />
  )
}
