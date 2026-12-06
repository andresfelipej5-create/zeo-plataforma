/**
 * Menú principal. 'etapa' indica en qué etapa del DEVELOPMENT_ROADMAP se construye.
 * Mientras un módulo no esté construido se muestra la página "Pendiente".
 */
export interface Modulo {
  ruta: string
  nombre: string
  etapa: number
  construido: boolean
}

export const MODULOS: Modulo[] = [
  { ruta: '/', nombre: 'Inicio', etapa: 7, construido: false },
  { ruta: '/clientes', nombre: 'Clientes', etapa: 1, construido: false },
  { ruta: '/cotizaciones', nombre: 'Cotizaciones', etapa: 2, construido: false },
  { ruta: '/proyectos', nombre: 'Proyectos', etapa: 3, construido: false },
  { ruta: '/calendario', nombre: 'Calendario', etapa: 3, construido: false },
  { ruta: '/costos', nombre: 'Costos y proveedores', etapa: 4, construido: false },
  { ruta: '/facturacion', nombre: 'Facturación', etapa: 5, construido: false },
  { ruta: '/cartera', nombre: 'Cartera y recaudo', etapa: 6, construido: false },
  { ruta: '/rentabilidad', nombre: 'Rentabilidad', etapa: 7, construido: false },
]
