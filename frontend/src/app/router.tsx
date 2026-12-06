import { createBrowserRouter } from 'react-router'
import { LoginPage } from '../features/auth/LoginPage'
import { PendientePage } from '../pages/PendientePage'
import { AppLayout } from './AppLayout'
import { MODULOS } from './modulos'

export const router = createBrowserRouter([
  { path: '/ingresar', element: <LoginPage /> },
  {
    element: <AppLayout />,
    children: MODULOS.map((m) => ({ path: m.ruta, element: <PendientePage /> })),
  },
])
