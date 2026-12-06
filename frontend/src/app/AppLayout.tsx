import { NavLink, Navigate, Outlet } from 'react-router'
import { useAuth } from '../features/auth/AuthContext'
import { MODULOS } from './modulos'

export function AppLayout() {
  const { usuario, cargando, cerrarSesion } = useAuth()

  if (cargando) return <p className="p-8 text-tinta-suave">Cargando…</p>
  if (!usuario) return <Navigate to="/ingresar" replace />

  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 border-r border-borde bg-superficie p-4">
        <p className="mb-6 px-3 text-xl font-semibold tracking-tight">ZËO</p>
        <nav className="space-y-1">
          {MODULOS.map((m) => (
            <NavLink
              key={m.ruta}
              to={m.ruta}
              end={m.ruta === '/'}
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2.5 text-base ${isActive ? 'bg-fondo font-medium' : 'text-tinta-suave hover:bg-fondo'}`
              }
            >
              {m.nombre}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="flex items-center justify-end gap-4 border-b border-borde bg-superficie px-6 py-3">
          <span className="text-sm text-tinta-suave">{usuario.first_name || usuario.username}</span>
          <button onClick={() => void cerrarSesion()} className="text-sm text-acento">
            Salir
          </button>
        </header>
        <main className="p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
