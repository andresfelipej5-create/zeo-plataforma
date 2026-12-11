import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from './api/client'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from './app/router'
import { AuthProvider } from './features/auth/AuthProvider'
import { EmpresaProvider } from './features/empresa/EmpresaProvider'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Reintentar solo si fue la conexión o el servidor; un «no existe» o «sin permiso» no cambia reintentando.
      retry: (fallos, error) => fallos < 1 && !(error instanceof ApiError && error.status < 500),
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <EmpresaProvider>
          <RouterProvider router={router} />
        </EmpresaProvider>
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
