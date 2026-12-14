import { useState } from 'react'
import { Icono } from '../components/Icono'
import { PanelLateral } from '../components/PanelLateral'
import { GUIAS } from './guias'
import type { Modulo } from './modulos'

/**
 * Botón «Guía» de la barra superior (UX_UI.md §7): abre, en un panel al lado, la guía del módulo donde está la
 * persona. Las instrucciones largas viven aquí y no ocupan la pantalla de trabajo.
 */
export function GuiaModulo({ modulo }: { modulo: Modulo | undefined }) {
  const [abierta, setAbierta] = useState(false)
  const guia = modulo ? GUIAS[modulo.ruta] : undefined
  if (!modulo || !guia) return null
  return (
    <>
      <button
        type="button"
        onClick={() => setAbierta(true)}
        aria-label={`Guía de ${modulo.nombre}`}
        title={`Guía de ${modulo.nombre}`}
        className="flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm text-tinta-suave transition-colors hover:bg-hundido hover:text-tinta"
      >
        <Icono nombre="ayuda" className="size-5" />
        <span className="hidden xl:inline">Guía</span>
      </button>
      {abierta && (
        <PanelLateral abierto titulo={`Guía de ${modulo.nombre}`} subtitulo={guia.resumen} onCerrar={() => setAbierta(false)}>
          <div className="space-y-6">
            <section aria-label="Cómo se hace">
              <h3 className="mb-3 text-sm font-semibold tracking-wide text-tinta-suave uppercase">Cómo se hace</h3>
              <ol className="space-y-3">
                {guia.pasos.map((p, i) => (
                  <li key={p.titulo} className="flex gap-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-acento-suave text-xs font-semibold text-acento">
                      {i + 1}
                    </span>
                    <span>
                      <strong className="block font-medium">{p.titulo}</strong>
                      <span className="text-sm text-tinta-suave">{p.texto}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            {guia.preguntas.length > 0 && (
              <section aria-label="Bueno saber">
                <h3 className="mb-2 text-sm font-semibold tracking-wide text-tinta-suave uppercase">Bueno saber</h3>
                <div className="divide-y divide-borde rounded-lg border border-borde">
                  {guia.preguntas.map((q) => (
                    <details key={q.pregunta} className="group px-4 py-3">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                        {q.pregunta}
                        <Icono
                          nombre="flecha-abajo"
                          className="size-4 shrink-0 text-tinta-tenue transition-transform group-open:rotate-180 motion-reduce:transition-none"
                        />
                      </summary>
                      <p className="mt-2 text-sm text-tinta-suave">{q.respuesta}</p>
                    </details>
                  ))}
                </div>
              </section>
            )}
            <p className="text-sm text-tinta-suave">
              En cada pantalla, el icono <Icono nombre="info" className="inline size-4 align-text-bottom" /> junto a un
              título o un campo explica qué es.
            </p>
          </div>
        </PanelLateral>
      )}
    </>
  )
}
