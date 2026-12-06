/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// El .env vive en la raíz del repositorio (compartido con el backend).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '')
  const backend = env.VITE_PROXY_TARGET || 'http://localhost:8000'
  return {
    envDir: '..',
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      // En desarrollo el navegador solo habla con Vite; Vite reenvía /api y /admin a Django.
      // Así la cookie de sesión y el CSRF funcionan como en producción (mismo origen).
      proxy: {
        '/api': { target: backend, changeOrigin: false },
        '/admin': { target: backend, changeOrigin: false },
        '/static': { target: backend, changeOrigin: false },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      globals: true,
    },
  }
})
