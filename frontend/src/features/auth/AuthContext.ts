import { createContext, useContext } from 'react'

export interface Usuario {
  id: number
  username: string
  first_name: string
  last_name: string
  email: string
  roles: string[]
  /** 'app.accion_modelo', p. ej. 'terceros.add_cliente'. Solo para mostrar u ocultar botones. */
  permisos: string[]
  is_superuser: boolean
}

export interface EstadoAuth {
  usuario: Usuario | null
  cargando: boolean
  /** La sesión se cerró sola (venció) mientras la persona trabajaba: «Ingresar» lo explica. */
  sesionVencida?: boolean
  iniciarSesion: (username: string, password: string) => Promise<void>
  cerrarSesion: () => Promise<void>
}

export const AuthContext = createContext<EstadoAuth | null>(null)

export function useAuth(): EstadoAuth {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}

/**
 * ¿El usuario tiene el permiso? Sirve para ocultar botones; la API siempre vuelve a validar.
 * Ejemplo: usePermiso('terceros.change_cliente').
 */
export function usePermiso(permiso: string): boolean {
  const { usuario } = useAuth()
  if (!usuario) return false
  return usuario.is_superuser || (usuario.permisos ?? []).includes(permiso)
}
