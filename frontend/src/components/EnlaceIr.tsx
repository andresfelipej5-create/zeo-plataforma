import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icono } from './Icono'

/** «Ver en el calendario →»: enlace a otra página, con la flecha que se mueve al pasar el mouse. */
export function EnlaceIr({ a, children, className = '' }: { a: string; children: ReactNode; className?: string }) {
  return (
    <Link
      to={a}
      className={`group inline-flex min-h-9 items-center gap-1.5 rounded font-medium text-acento underline-offset-4 hover:underline ${className}`}
    >
      {children}
      <Icono nombre="ir" className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
    </Link>
  )
}
