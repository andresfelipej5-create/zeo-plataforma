/** Lectura en voz alta con la voz del propio navegador (Web Speech API): sin servicios externos ni costos. */

export function puedeHablar(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
}

/** Lee `texto` en voz alta en español; si hay una voz de Colombia o en español, la usa. */
export function hablar(texto: string, alTerminar?: () => void) {
  if (!puedeHablar()) return
  const voz = window.speechSynthesis
  voz.cancel()
  const frase = new SpeechSynthesisUtterance(texto)
  frase.lang = 'es-CO'
  frase.rate = 0.95
  const voces = voz.getVoices()
  frase.voice = voces.find((v) => v.lang === 'es-CO') ?? voces.find((v) => v.lang.startsWith('es')) ?? null
  if (alTerminar) {
    frase.onend = alTerminar
    frase.onerror = alTerminar
  }
  voz.speak(frase)
}

export function callar() {
  if (puedeHablar()) window.speechSynthesis.cancel()
}
