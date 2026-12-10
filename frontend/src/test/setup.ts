import '@testing-library/jest-dom/vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ZonaNotificaciones } from '../components/Notificaciones'
import { limpiarNotificaciones } from '../components/notificar'

// En la aplicación la zona de notificaciones vive en el marco (AppLayout). Las pruebas montan páginas sueltas, así
// que aquí se monta una zona por prueba para que los mensajes «Listo: …» se puedan buscar con `screen`.
let raiz: Root | null = null
let contenedor: HTMLDivElement | null = null

beforeEach(() => {
  contenedor = document.createElement('div')
  document.body.appendChild(contenedor)
  raiz = createRoot(contenedor)
  act(() => raiz?.render(createElement(ZonaNotificaciones)))
})

afterEach(() => {
  act(() => {
    limpiarNotificaciones()
    raiz?.unmount()
  })
  contenedor?.remove()
  raiz = null
  contenedor = null
})
