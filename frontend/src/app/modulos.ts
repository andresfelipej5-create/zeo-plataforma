import type { NombreIcono } from '../components/Icono'

/**
 * Menú principal, agrupado por para qué se usa (docs/UI_AUDITORIA.md §2.5) y, dentro de cada grupo, en el orden del
 * flujo del negocio (UX_UI.md §4). 'etapa' indica en qué etapa del DEVELOPMENT_ROADMAP se construye.
 * Mientras un módulo no esté construido, su ruta muestra la página "Pendiente" (ver router.tsx).
 */
export type GrupoModulo = 'Día a día' | 'Ventas' | 'Dinero' | 'Directorio'

export interface Modulo {
  ruta: string
  nombre: string
  icono: NombreIcono
  grupo: GrupoModulo
  etapa: number
  construido: boolean
}

export const GRUPOS: GrupoModulo[] = ['Día a día', 'Ventas', 'Dinero', 'Directorio']

export const MODULOS: Modulo[] = [
  // Inicio = «Su día» (agenda y recordatorios, etapa 3); las cifras del tablero se suman en la etapa 7.
  { ruta: '/', nombre: 'Inicio', icono: 'inicio', grupo: 'Día a día', etapa: 3, construido: true },
  { ruta: '/calendario', nombre: 'Calendario', icono: 'calendario', grupo: 'Día a día', etapa: 3, construido: true },
  { ruta: '/cotizaciones', nombre: 'Cotizaciones', icono: 'cotizaciones', grupo: 'Ventas', etapa: 2, construido: true },
  { ruta: '/proyectos', nombre: 'Proyectos', icono: 'proyectos', grupo: 'Ventas', etapa: 3, construido: true },
  { ruta: '/facturacion', nombre: 'Facturación', icono: 'facturacion', grupo: 'Ventas', etapa: 5, construido: true },
  // «Costos y pagos» (etapa 4) quedó dentro de Cartera como «Por pagar» (T-40); /costos redirige allá.
  { ruta: '/cartera', nombre: 'Cartera', icono: 'cartera', grupo: 'Dinero', etapa: 6, construido: true },
  // Egresos generales (impuestos, nómina, arriendo…): primera versión (D-21), etapa 10.
  { ruta: '/egresos', nombre: 'Egresos', icono: 'egresos', grupo: 'Dinero', etapa: 10, construido: true },
  { ruta: '/rentabilidad', nombre: 'Rentabilidad', icono: 'rentabilidad', grupo: 'Dinero', etapa: 7, construido: true },
  // Control tributario (T-67, E7-2): IVA, retenciones, reservas y calendario. Solo con permiso y acceso por empresa.
  { ruta: '/impuestos', nombre: 'Control tributario', icono: 'impuestos', grupo: 'Dinero', etapa: 7, construido: true },
  { ruta: '/clientes', nombre: 'Clientes', icono: 'clientes', grupo: 'Directorio', etapa: 1, construido: true },
  { ruta: '/proveedores', nombre: 'Proveedores', icono: 'proveedores', grupo: 'Directorio', etapa: 1, construido: true },
]

/** El módulo al que pertenece una ruta (`/cotizaciones/12` → Cotizaciones). */
export function moduloDeRuta(pathname: string): Modulo | undefined {
  if (pathname === '/') return MODULOS[0]
  if (pathname.startsWith('/costos')) return MODULOS.find((m) => m.ruta === '/cartera')
  return MODULOS.find((m) => m.ruta !== '/' && (pathname === m.ruta || pathname.startsWith(`${m.ruta}/`)))
}
