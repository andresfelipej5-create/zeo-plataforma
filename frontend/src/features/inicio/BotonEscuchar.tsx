import { useEffect, useState } from 'react'
import { Boton } from '../../components/Boton'
import { callar, hablar, puedeHablar } from './voz'

/** Botón «Escuchar»: la plataforma le lee el resumen. Se oculta si el navegador no tiene voz. */
export function BotonEscuchar({ texto, etiqueta = 'Escuchar' }: { texto: string; etiqueta?: string }) {
  const [hablando, setHablando] = useState(false)

  // Si se sale de la página, deja de hablar.
  useEffect(() => callar, [])

  if (!puedeHablar()) return null
  return (
    <Boton
      variante="secundario"
      icono="altavoz"
      aria-pressed={hablando}
      onClick={() => {
        if (hablando) {
          callar()
          setHablando(false)
        } else {
          setHablando(true)
          hablar(texto, () => setHablando(false))
        }
      }}
    >
      {hablando ? 'Callar' : etiqueta}
    </Boton>
  )
}
