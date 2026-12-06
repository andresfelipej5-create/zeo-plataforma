import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, ApiError } from '../../api/client'

export interface Usuario {
  id: number
  username: string
  first_name: string
  last_name: string
  email: string
  roles: string[]
  is_superuser: boolean
}

interface EstadoAuth {
  usuario: Usuario | null
  cargando: boolean
  iniciarSesion: (username: string, password: string) => Promise<void>
  cerrarSesion: () => Promise<void>
}

const AuthContext = createContext<EstadoAuth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    api<Usuario>('/auth/yo/')
      .then(setUsuario)
      .catch((e: unknown) => {
        if (!(e instanceof ApiError)) console.error(e)
        setUsuario(null)
      })
      .finally(() => setCargando(false))
  }, [])

  const iniciarSesion = useCallback(async (username: string, password: string) => {
    const u = await api<Usuario>('/auth/login/', { method: 'POST', body: JSON.stringify({ username, password }) })
    setUsuario(u)
  }, [])

  const cerrarSesion = useCallback(async () => {
    await api('/auth/logout/', { method: 'POST' })
    setUsuario(null)
  }, [])

  return (
    <AuthContext.Provider value={{ usuario, cargando, iniciarSesion, cerrarSesion }}>{children}</AuthContext.Provider>
  )
}

export function useAuth(): EstadoAuth {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
