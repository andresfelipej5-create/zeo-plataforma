import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { useAuth } from './AuthContext'

export function LoginPage() {
  const { usuario, iniciarSesion } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to="/" replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setEnviando(true)
    try {
      await iniciarSesion(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={enviar} className="w-full max-w-sm space-y-5 rounded-2xl bg-superficie p-8 shadow-sm">
        <h1 className="text-2xl font-semibold tracking-tight">ZËO</h1>
        <p className="text-tinta-suave">Ingrese con su usuario y contraseña.</p>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Usuario</span>
          <input
            className="w-full rounded-lg border border-borde px-3 py-3 text-base"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Contraseña</span>
          <input
            type="password"
            className="w-full rounded-lg border border-borde px-3 py-3 text-base"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-peligro">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={enviando}
          className="w-full rounded-lg bg-marca py-3 text-base font-medium text-white disabled:opacity-60"
        >
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </main>
  )
}
