import { Link } from 'react-router'
import { Icono } from './Icono'

/** «← Clientes»: regreso a la lista desde una ficha (miga de pan de un nivel). */
export function EnlaceVolver({ a, texto }: { a: string; texto: string }) {
  return (
    <Link
      to={a}
      className="group area-tactil inline-flex min-h-9 items-center gap-1.5 rounded-lg pr-2 text-sm font-medium text-tinta-suave transition-colors hover:text-tinta"
    >
      <Icono nombre="volver" className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5" />
      {texto}
    </Link>
  )
}
