import { useState } from 'react'
import { SelectorBuscable } from '../../components/SelectorBuscable'
import { useDebounce } from '../../lib/useDebounce'
import { useCliente, useClientes } from './api'

/** Filtro de cliente para historiales: busca en el servidor; sin opción de crear. */
export function FiltroCliente({ valor, onCambio }: { valor: number | null; onCambio: (id: number | null) => void }) {
  const [texto, setTexto] = useState('')
  const search = useDebounce(texto.trim())
  const { data, isFetching } = useClientes({ search })
  const { data: elegido } = useCliente(valor)
  return (
    <SelectorBuscable
      etiqueta="Cliente"
      placeholder="Todos los clientes"
      opciones={(data?.results ?? []).map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
      valor={valor}
      etiquetaValor={elegido?.nombre}
      cargando={isFetching}
      onBuscar={setTexto}
      onCambio={(v) => onCambio(v === null ? null : Number(v))}
    />
  )
}
