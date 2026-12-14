import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router'
import { erroresDeApi } from '../../api/tipos'
import { Logo } from '../../app/Logo'
import { Aviso } from '../../components/Aviso'
import { Boton } from '../../components/Boton'
import { CampoTexto } from '../../components/CampoTexto'
import { Casilla } from '../../components/Casilla'
import { useAuth } from './AuthContext'

export function LoginPage() {
  const { usuario, sesionVencida, iniciarSesion } = useAuth()
  const ubicacion = useLocation()
  const desde = (ubicacion.state as { desde?: string } | null)?.desde
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [verClave, setVerClave] = useState(false)

  if (usuario) return <Navigate to={desde && desde !== '/ingresar' ? desde : '/'} replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setEnviando(true)
    try {
      await iniciarSesion(username, password)
    } catch (err) {
      setError(erroresDeApi(err).general ?? 'No se pudo ingresar. Intenta de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-6">
      {/* Fondo: luz de estudio suave (decorativo). */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 left-1/2 size-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--color-superficie),transparent)] opacity-90"
      />
      <div className="relative w-full max-w-sm motion-safe:animate-escalar">
        <form onSubmit={enviar} className="space-y-5 rounded-2xl border border-borde bg-superficie p-8 shadow-elevada">
          <div className="space-y-2">
            <h1>
              <Logo />
            </h1>
            <p className="text-tinta-suave">Ingresa con tu usuario y contraseña.</p>
          </div>
          {sesionVencida && !error && (
            <Aviso tono="alerta">Tu sesión se cerró por seguridad. Ingresa de nuevo y seguirás donde estabas.</Aviso>
          )}
          <CampoTexto
            etiqueta="Usuario"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
          <CampoTexto
            etiqueta="Contraseña"
            type={verClave ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          {/* Ver lo escrito evita el error más común al ingresar (una letra de más o las mayúsculas activas). */}
          <Casilla
            etiqueta="Mostrar la contraseña"
            checked={verClave}
            onChange={(e) => setVerClave(e.target.checked)}
          />
          {error && <Aviso tono="peligro">{error}</Aviso>}
          <Boton type="submit" className="w-full" cargando={enviando} textoCargando="Ingresando…">
            Ingresar
          </Boton>
        </form>
        <p className="mt-6 text-center text-sm text-tinta-suave">Plataforma de control de ZËO y JB</p>
      </div>
    </main>
  )
}
