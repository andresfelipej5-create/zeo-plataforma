import type { ComponentType } from 'react'
import type { RouteObject } from 'react-router'
import { createBrowserRouter } from 'react-router'
import { LoginPage } from '../features/auth/LoginPage'
import { PendientePage } from '../pages/PendientePage'
import { AppLayout, PantallaCargando } from './AppLayout'
import { MODULOS } from './modulos'
import { PaginaError, PaginaNoEncontrada } from './PaginaError'

/**
 * Cada pantalla se descarga solo cuando se abre (carga por partes): el primer ingreso es más rápido porque no baja
 * de una vez el código de todos los módulos. `pagina(() => import(...), 'Nombre')` arma la ruta perezosa.
 */
function pagina<M extends Record<string, unknown>>(cargar: () => Promise<M>, nombre: keyof M) {
  return async () => ({ Component: (await cargar())[nombre] as ComponentType })
}

/** Rutas de los módulos ya construidos. Cada módulo nuevo agrega aquí las suyas. */
const RUTAS_MODULOS: RouteObject[] = [
  // «Su día»: saludo, agenda y recordatorios (el tablero con cifras llega en la etapa 7)
  { path: '/', lazy: pagina(() => import('../features/inicio/InicioPage'), 'InicioPage') },
  // Etapa 1 — terceros
  { path: '/clientes', lazy: pagina(() => import('../features/clientes/ClientesPage'), 'ClientesPage') },
  { path: '/clientes/nuevo', lazy: pagina(() => import('../features/clientes/ClienteFichaPage'), 'ClienteFichaPage') },
  { path: '/clientes/:id', lazy: pagina(() => import('../features/clientes/ClienteFichaPage'), 'ClienteFichaPage') },
  { path: '/proveedores', lazy: pagina(() => import('../features/proveedores/ProveedoresPage'), 'ProveedoresPage') },
  {
    path: '/proveedores/nuevo',
    lazy: pagina(() => import('../features/proveedores/ProveedorFichaPage'), 'ProveedorFichaPage'),
  },
  {
    path: '/proveedores/:id',
    lazy: pagina(() => import('../features/proveedores/ProveedorFichaPage'), 'ProveedorFichaPage'),
  },
  // Etapa 2 — cotizaciones
  { path: '/cotizaciones', lazy: pagina(() => import('../features/cotizaciones/CotizacionesPage'), 'CotizacionesPage') },
  {
    path: '/cotizaciones/nueva',
    lazy: pagina(() => import('../features/cotizaciones/CotizacionFichaPage'), 'CotizacionFichaPage'),
  },
  {
    path: '/cotizaciones/:id',
    lazy: pagina(() => import('../features/cotizaciones/CotizacionFichaPage'), 'CotizacionFichaPage'),
  },
  {
    path: '/cotizaciones/:id/documento',
    lazy: pagina(() => import('../features/cotizaciones/CotizacionDocumentoPage'), 'CotizacionDocumentoPage'),
  },
  // Etapa 3 — proyectos y programación
  { path: '/proyectos', lazy: pagina(() => import('../features/proyectos/ProyectosPage'), 'ProyectosPage') },
  { path: '/proyectos/nuevo', lazy: pagina(() => import('../features/proyectos/ProyectoFichaPage'), 'ProyectoFichaPage') },
  { path: '/proyectos/:id', lazy: pagina(() => import('../features/proyectos/ProyectoFichaPage'), 'ProyectoFichaPage') },
  { path: '/calendario', lazy: pagina(() => import('../features/calendario/CalendarioPage'), 'CalendarioPage') },
  // Etapa 4 — costos: «Costos y pagos» ahora es «Por pagar» en Cartera (T-40); la ruta vieja redirige
  { path: '/costos', lazy: pagina(() => import('../features/costos/CostosPage'), 'CostosPage') },
  // Etapa 5 — facturación
  { path: '/facturacion', lazy: pagina(() => import('../features/facturacion/FacturacionPage'), 'FacturacionPage') },
  // Etapa 6 — cartera: centro de control de lo que se cobra y lo que se paga (E6-5)
  { path: '/cartera', lazy: pagina(() => import('../features/cartera/CarteraPage'), 'CarteraPage') },
  // Etapa 7 - rentabilidad por trabajo y agregada (E7-1)
  { path: '/rentabilidad', lazy: pagina(() => import('../features/rentabilidad/RentabilidadPage'), 'RentabilidadPage') },
  // Control tributario (T-67)
  { path: '/impuestos', lazy: pagina(() => import('../features/tributario/ControlTributarioPage'), 'ControlTributarioPage') },
  {
    path: '/impuestos/informe',
    lazy: pagina(() => import('../features/tributario/InformeTributarioPage'), 'InformeTributarioPage'),
  },
  // Etapa 10 — egresos generales (D-21)
  { path: '/egresos', lazy: pagina(() => import('../features/egresos/EgresosPage'), 'EgresosPage') },
]

/** Los módulos aún no construidos muestran una página honesta de "pendiente". */
const RUTAS_PENDIENTES: RouteObject[] = MODULOS.filter((m) => !m.construido).map((m) => ({
  path: m.ruta,
  element: <PendientePage />,
}))

export const router = createBrowserRouter([
  { path: '/ingresar', element: <LoginPage />, errorElement: <PaginaError /> },
  {
    element: <AppLayout />,
    errorElement: <PaginaError />,
    hydrateFallbackElement: <PantallaCargando />,
    children: [
      // Si una pantalla falla, el error se muestra dentro del marco: el menú sigue a mano.
      {
        errorElement: <PaginaError dentro />,
        children: [...RUTAS_MODULOS, ...RUTAS_PENDIENTES, { path: '*', element: <PaginaNoEncontrada /> }],
      },
    ],
  },
])
