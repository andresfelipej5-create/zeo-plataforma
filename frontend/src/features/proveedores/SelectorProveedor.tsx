import { useState } from 'react'
import { erroresDeApi } from '../../api/tipos'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { useDebounce } from '../../lib/useDebounce'
import { usePermiso } from '../auth/AuthContext'
import { useGuardarProveedor, useProveedores } from './api'
import { textoCondicion, type Proveedor } from './types'

interface Props {
  valor: number | null
  etiquetaValor?: string
  onCambio: (proveedor: Pick<Proveedor, 'id' | 'nombre' | 'dias_credito' | 'condicion_pago'> | null) => void
  error?: string | null
  disabled?: boolean
}

/** Busca proveedores activos en el servidor y permite crear uno nuevo con solo el nombre. */
export function SelectorProveedor({ valor, etiquetaValor, onCambio, error, disabled }: Props) {
  const [texto, setTexto] = useState('')
  const search = useDebounce(texto.trim())
  const { data, isFetching } = useProveedores({ search, activo: 'true' })
  const crear = useGuardarProveedor()
  const puedeCrear = usePermiso('terceros.add_proveedor')
  const [errorCrear, setErrorCrear] = useState<string | null>(null)
  const lista = data?.results ?? []

  const opciones = lista.map((p) => ({
    valor: p.id,
    etiqueta: p.nombre,
    detalle: p.condicion_pago
      ? p.dias_credito !== null
        ? `${p.dias_credito} días de crédito`
        : textoCondicion(p.condicion_pago)
      : undefined,
  }))

  return (
    <SelectorBuscable
      etiqueta="Proveedor"
      obligatorio
      opciones={opciones}
      valor={valor}
      etiquetaValor={etiquetaValor}
      cargando={isFetching}
      disabled={disabled}
      error={errorCrear ?? error}
      onBuscar={setTexto}
      onCambio={(v) => {
        setErrorCrear(null)
        onCambio(v === null ? null : (lista.find((p) => p.id === v) ?? null))
      }}
      onCrear={
        puedeCrear
          ? async (nombre) => {
              setErrorCrear(null)
              try {
                const nuevo = await crear.mutateAsync({ datos: { nombre } })
                onCambio(nuevo)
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
