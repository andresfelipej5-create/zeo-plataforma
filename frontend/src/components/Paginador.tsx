import { TAMANO_PAGINA } from '../api/tipos'
import { Boton } from './Boton'

interface Props {
  pagina: number
  total: number
  onCambio: (pagina: number) => void
  tamano?: number
}

/** "Mostrando 51–100 de 230" con Anterior / Siguiente. No se muestra si todo cabe en una página. */
export function Paginador({ pagina, total, onCambio, tamano = TAMANO_PAGINA }: Props) {
  const paginas = Math.max(1, Math.ceil(total / tamano))
  if (paginas <= 1) return null
  const desde = (pagina - 1) * tamano + 1
  const hasta = Math.min(pagina * tamano, total)
  return (
    <nav aria-label="Paginación" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-tinta-suave tabular-nums">
        Mostrando <span className="font-medium text-tinta">{desde}–{hasta}</span> de {total}
      </p>
      <div className="flex gap-2">
        <Boton
          variante="secundario"
          tamano="sm"
          icono="flecha-izquierda"
          disabled={pagina <= 1}
          onClick={() => onCambio(pagina - 1)}
        >
          Anterior
        </Boton>
        <Boton variante="secundario" tamano="sm" disabled={pagina >= paginas} onClick={() => onCambio(pagina + 1)}>
          Siguiente
        </Boton>
      </div>
    </nav>
  )
}
