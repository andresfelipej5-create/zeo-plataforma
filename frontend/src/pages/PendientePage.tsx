import { useLocation } from 'react-router'
import { MODULOS } from '../app/modulos'
import { EstadoVacio } from '../components/EstadoVacio'

/** Página honesta para módulos aún no construidos: no simula datos. */
export function PendientePage() {
  const { pathname } = useLocation()
  const modulo = MODULOS.find((m) => m.ruta === pathname)
  return (
    <EstadoVacio
      icono="reloj"
      titulo={`${modulo?.nombre ?? 'Esta sección'} todavía no está disponible`}
      descripcion="Estará lista en una próxima versión de la plataforma. Mientras tanto, sigue usando la forma de siempre."
    />
  )
}
