import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Boton } from '../../components/Boton'
import { Icono } from '../../components/Icono'
import { useAuth } from '../auth/AuthContext'
import { BotonEscuchar } from './BotonEscuchar'
import { textoParaEscuchar } from './mensajes'
import { useRecordatorio } from './useRecordatorio'

/** Campana de la barra superior: cuántos trabajos hay hoy. Lleva a «Su día». */
export function CampanaRecordatorio() {
  const { permitido, resumen, pendiente } = useRecordatorio()
  if (!permitido || !resumen) return null
  const n = resumen.hoy.length
  const texto = n === 0 ? 'Hoy no tienes trabajos' : n === 1 ? 'Hoy tienes 1 trabajo' : `Hoy tienes ${n} trabajos`
  return (
    <Link
      to="/"
      aria-label={`Recordatorios. ${texto}.`}
      title={texto}
      className="relative flex size-10 items-center justify-center rounded-lg text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
    >
      <Icono nombre="campana" className={pendiente ? 'size-5 origin-top motion-safe:animate-pulse' : 'size-5'} />
      {n > 0 && (
        <span className="absolute top-1 right-1 flex size-4.5 min-w-4.5 items-center justify-center rounded-full bg-acento px-1 text-[0.6875rem] font-semibold text-sobre-acento ring-2 ring-superficie">
          {n}
        </span>
      )}
    </Link>
  )
}

/**
 * Recordatorio diario: la primera vez que se abre la plataforma cada día aparece arriba con el resumen del día,
 * en cualquier página (en «Su día» no hace falta: ya está ahí). «Entendido» lo guarda hasta mañana.
 */
export function AvisoRecordatorio() {
  const { usuario } = useAuth()
  const { pathname } = useLocation()
  const { permitido, agenda, resumen, pendiente, marcarVisto } = useRecordatorio()
  const [hora] = useState(() => new Date().getHours())
  if (!permitido || !agenda || !resumen || !pendiente || pathname === '/') return null
  const nombre = usuario?.first_name || ''

  return (
    <section
      aria-label="Recordatorio de hoy"
      className="mb-6 flex flex-col gap-4 rounded-xl border border-acento/20 bg-acento-suave p-4 shadow-tarjeta motion-safe:animate-aparecer sm:flex-row sm:items-center print:hidden"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-superficie text-acento shadow-tarjeta">
        <Icono nombre="campana" />
      </span>
      <div className="flex-1">
        <p className="font-semibold">Recordatorio de hoy</p>
        <p className="text-tinta">{resumen.frases.slice(0, 2).join(' ')}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <BotonEscuchar texto={textoParaEscuchar(nombre, hora, agenda)} />
        <Link
          to="/"
          onClick={marcarVisto}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-acento px-4 font-medium text-sobre-acento shadow-tarjeta transition-colors hover:bg-acento-hover"
        >
          Ver mi día
          <Icono nombre="ir" className="size-4" />
        </Link>
        <Boton variante="secundario" onClick={marcarVisto}>
          Entendido
        </Boton>
      </div>
    </section>
  )
}
