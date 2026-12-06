import { createContext, useContext } from 'react'

export interface Usuario {
  id: number
  username: string
  first_name: string
  last_name: string
  email: string
  roles: string[]
  is_superuser: boolean
}

export interface EstadoAuth {
  usuario: Usuario | null
  cargando: boolean
  iniciarSesion: (username: string, password: string) => Promise<void>
  cerrarSesion: () => Promise<void>
}

export const AuthContext = createContext<EstadoAuth | null>(null)

export function useAuth(): EstadoAuth {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}
