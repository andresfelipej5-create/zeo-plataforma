import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError, EVENTO_SESION_CERRADA } from '../../api/client'
import { AuthContext, type Usuario } from './AuthContext'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)
  const [sesionVencida, setSesionVencida] = useState(false)

  useEffect(() => {
    api<Usuario>('/auth/yo/')
      .then(setUsuario)
      .catch((e: unknown) => {
        if (!(e instanceof ApiError)) console.error(e)
        setUsuario(null)
      })
      .finally(() => setCargando(false))
  }, [])

  // La sesión venció (o se cerró en otra pestaña): volver a «Ingresar» sin dejar datos del usuario en memoria.
  useEffect(() => {
    function alCerrarse() {
      setSesionVencida(true)
      setUsuario(null)
      queryClient.clear()
    }
    window.addEventListener(EVENTO_SESION_CERRADA, alCerrarse)
    return () => window.removeEventListener(EVENTO_SESION_CERRADA, alCerrarse)
  }, [queryClient])

  const iniciarSesion = useCallback(
    async (username: string, password: string) => {
      const u = await api<Usuario>('/auth/login/', { method: 'POST', body: JSON.stringify({ username, password }) })
      queryClient.clear()
      setSesionVencida(false)
      setUsuario(u)
    },
    [queryClient],
  )

  // Salir siempre funciona en pantalla, aunque el servidor no responda: la sesión del navegador se olvida igual.
  const cerrarSesion = useCallback(async () => {
    try {
      await api('/auth/logout/', { method: 'POST' })
    } catch (e) {
      if (!(e instanceof ApiError)) console.error(e)
    } finally {
      queryClient.clear()
      setSesionVencida(false)
      setUsuario(null)
    }
  }, [queryClient])

  return (
    <AuthContext.Provider value={{ usuario, cargando, sesionVencida, iniciarSesion, cerrarSesion }}>
      {children}
    </AuthContext.Provider>
  )
}
