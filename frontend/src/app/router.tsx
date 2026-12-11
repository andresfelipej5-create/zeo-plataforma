import type { RouteObject } from 'react-router'
import { createBrowserRouter } from 'react-router'
import { LoginPage } from '../features/auth/LoginPage'
import { CalendarioPage } from '../features/calendario/CalendarioPage'
import { CarteraPage } from '../features/cartera/CarteraPage'
import { ClienteFichaPage } from '../features/clientes/ClienteFichaPage'
import { ClientesPage } from '../features/clientes/ClientesPage'
import { CostosPage } from '../features/costos/CostosPage'
import { CotizacionDocumentoPage } from '../features/cotizaciones/CotizacionDocumentoPage'
import { CotizacionesPage } from '../features/cotizaciones/CotizacionesPage'
import { CotizacionFichaPage } from '../features/cotizaciones/CotizacionFichaPage'
import { EgresosPage } from '../features/egresos/EgresosPage'
import { FacturacionPage } from '../features/facturacion/FacturacionPage'
import { InicioPage } from '../features/inicio/InicioPage'
import { ProveedorFichaPage } from '../features/proveedores/ProveedorFichaPage'
import { ProveedoresPage } from '../features/proveedores/ProveedoresPage'
import { ProyectoFichaPage } from '../features/proyectos/ProyectoFichaPage'
import { ProyectosPage } from '../features/proyectos/ProyectosPage'
import { RentabilidadPage } from '../features/rentabilidad/RentabilidadPage'
import { PendientePage } from '../pages/PendientePage'
import { AppLayout } from './AppLayout'
import { MODULOS } from './modulos'

/** Rutas de los módulos ya construidos. Cada módulo nuevo agrega aquí las suyas. */
const RUTAS_MODULOS: RouteObject[] = [
  // «Su día»: saludo, agenda y recordatorios (el tablero con cifras llega en la etapa 7)
  { path: '/', element: <InicioPage /> },
  // Etapa 1 — terceros
  { path: '/clientes', element: <ClientesPage /> },
  { path: '/clientes/nuevo', element: <ClienteFichaPage /> },
  { path: '/clientes/:id', element: <ClienteFichaPage /> },
  { path: '/proveedores', element: <ProveedoresPage /> },
  { path: '/proveedores/nuevo', element: <ProveedorFichaPage /> },
  { path: '/proveedores/:id', element: <ProveedorFichaPage /> },
  // Etapa 2 — cotizaciones
  { path: '/cotizaciones', element: <CotizacionesPage /> },
  { path: '/cotizaciones/nueva', element: <CotizacionFichaPage /> },
  { path: '/cotizaciones/:id', element: <CotizacionFichaPage /> },
  { path: '/cotizaciones/:id/documento', element: <CotizacionDocumentoPage /> },
  // Etapa 3 — proyectos y programación
  { path: '/proyectos', element: <ProyectosPage /> },
  { path: '/proyectos/nuevo', element: <ProyectoFichaPage /> },
  { path: '/proyectos/:id', element: <ProyectoFichaPage /> },
  { path: '/calendario', element: <CalendarioPage /> },
  // Etapa 4 — costos: «Costos y pagos» ahora es «Por pagar» en Cartera (T-40); la ruta vieja redirige
  { path: '/costos', element: <CostosPage /> },
  // Etapa 5 — facturación
  { path: '/facturacion', element: <FacturacionPage /> },
  // Etapa 6 — cartera: centro de control de lo que se cobra y lo que se paga (E6-5)
  { path: '/cartera', element: <CarteraPage /> },
  // Etapa 7 - rentabilidad por trabajo y agregada (E7-1)
  { path: '/rentabilidad', element: <RentabilidadPage /> },
  // Etapa 10 — egresos generales (D-21)
  { path: '/egresos', element: <EgresosPage /> },
]

/** Los módulos aún no construidos muestran una página honesta de "pendiente". */
const RUTAS_PENDIENTES: RouteObject[] = MODULOS.filter((m) => !m.construido).map((m) => ({
  path: m.ruta,
  element: <PendientePage />,
}))

export const router = createBrowserRouter([
  { path: '/ingresar', element: <LoginPage /> },
  { element: <AppLayout />, children: [...RUTAS_MODULOS, ...RUTAS_PENDIENTES] },
])
