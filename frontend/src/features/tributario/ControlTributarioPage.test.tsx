import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext, type FiltroEmpresa } from '../empresa/EmpresaContext'
import { ControlTributarioPage } from './ControlTributarioPage'

const VER = 'tributario.view_perfiltributario'

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: { id: 1, username: 'mama', first_name: '', last_name: '', email: '', roles: [], permisos, is_superuser: false },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

const obligacion = {
  id: 7,
  nombre: 'IVA noviembre - diciembre 2026',
  impuesto: 'IVA',
  periodicidad: 'BIMESTRAL',
  periodo_inicio: '2026-11-01',
  periodo_fin: '2026-12-31',
  cuota: 1,
  fecha_vencimiento: '2027-01-13',
  origen: 'CALENDARIO',
  fuente_fecha: 'Decreto 2229 de 2023',
  fecha_por_validar: false,
  estado_registrado: 'PENDIENTE',
  estado: 'PENDIENTE',
  estimado: '1900000.00',
  estimado_por_validar: false,
  motivo_estimado: '',
  detalle_estimado: [],
  valor_declarado: null,
  fecha_presentacion: null,
  numero_formulario: '',
  pagado: '0.00',
  saldo: '1900000.00',
  ajuste: '0.00',
  nota_ajuste: '',
  en_curso: true,
  reserva: 'IVA',
  notas: '',
}

const ind = (valor: string, anterior = '0.00', variacion: string | null = null) => ({ valor, anterior, variacion })

const TABLERO = {
  hoy: '2026-12-11',
  rango: { desde: '2026-12-01', hasta: '2026-12-11' },
  rango_anterior: { desde: '2026-11-01', hasta: '2026-11-30' },
  claves: {
    debo: '1900000.00',
    debo_por_validar: true,
    obligaciones_pendientes: 1,
    sin_fecha: 0,
    obligaciones_creadas: true,
    reservado: '500000.00',
    recomendado: '1900000.00',
    diferencia: '1400000.00',
    con_soporte_bancario: '0.00',
    proximas: [obligacion],
  },
  indicadores: {
    iva_generado: ind('1900000.00', '1000000.00', '90.0'),
    iva_recaudado: ind('0.00'),
    iva_descontable: { ...ind('0.00'), por_revisar: '0.00' },
    iva_estimado: ind('1900000.00'),
    retenciones_recibidas: ind('0.00'),
    retenciones_practicadas: ind('0.00'),
    ventas: ind('10000000.00'),
    retenciones_por_pagar: { valor: '0.00' },
    dinero_reservado: { valor: '500000.00' },
    proximas_obligaciones: { valor: 0 },
  },
  serie: [],
  comparativo_obligaciones: [{ impuesto: 'IVA', saldo: '1900000.00' }],
  reservas: [],
  alertas: [
    {
      clave: 'ZEO|reserva|1400000.00',
      tono: 'alerta',
      titulo: 'Te falta reservar dinero',
      mensaje: 'Te recomendamos reservar $ 1.400.000 adicionales para cubrir el valor estimado de tus obligaciones.',
      seccion: 'reservas',
    },
  ],
}

const EMPRESAS = [
  { codigo: 'ZEO', nombre: 'ZËO SAS', tipo_persona: 'JURIDICA', responsable_iva: true, perfil_creado: true, faltantes: 0 },
  { codigo: 'JB', nombre: 'Johan B.', tipo_persona: 'NATURAL', responsable_iva: false, perfil_creado: false, faltantes: 2 },
]

function montar({ permisos = [VER], empresa = 'AMBAS' as FiltroEmpresa, empresas = EMPRESAS } = {}) {
  const pedidos: { url: string; metodo: string; cuerpo: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, opciones: RequestInit = {}) => {
      pedidos.push({ url, metodo: opciones.method ?? 'GET', cuerpo: opciones.body ? JSON.parse(String(opciones.body)) : null })
      const r = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } })
      if (url.includes('/tributario/empresas/')) return r(empresas)
      if (url.includes('/tributario/tablero/')) return r(TABLERO)
      if (url.includes('/tributario/alertas/revisar/')) return r({ ok: true })
      return r({})
    }),
  )
  document.cookie = 'csrftoken=prueba'
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth(permisos)}>
        <EmpresaContext.Provider value={{ empresa, setEmpresa: () => {} }}>
          <MemoryRouter initialEntries={['/impuestos']}>
            <ControlTributarioPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return pedidos
}

afterEach(() => vi.unstubAllGlobals())

test('el resumen responde primero cuánto debo, cuánto tengo reservado y qué viene', async () => {
  const pedidos = montar()
  const debo = await screen.findByRole('region', { name: '¿Cuánto debo aproximadamente?' })
  expect(within(debo).getByText(/1\.900\.000/)).toBeInTheDocument()
  expect(within(debo).getByText(/por validar/i)).toBeInTheDocument()
  const reservado = screen.getByRole('region', { name: '¿Cuánto tengo reservado?' })
  expect(within(reservado).getByText(/reservar \$\s?1\.400\.000 adicionales/)).toBeInTheDocument()
  const proximas = screen.getByRole('region', { name: '¿Qué debo hacer próximamente?' })
  expect(within(proximas).getByText('IVA noviembre - diciembre 2026')).toBeInTheDocument()
  // Con «Ambas» arriba, se consulta un solo contribuyente (el primero permitido), nunca los dos mezclados.
  const tablero = pedidos.find((p) => p.url.includes('/tablero/'))!
  expect(tablero.url).toContain('empresa=ZEO')
  expect(tablero.url).toContain('desde=')
  expect(screen.getByText(/\+90 % frente al periodo anterior/)).toBeInTheDocument()
})

test('una alerta se puede marcar como revisada', async () => {
  const pedidos = montar()
  await screen.findByText('Te falta reservar dinero')
  await userEvent.click(screen.getByRole('button', { name: 'Marcar como revisada' }))
  const revisar = pedidos.find((p) => p.url.includes('/alertas/revisar/'))!
  expect(revisar.metodo).toBe('POST')
  expect(revisar.cuerpo).toEqual({ clave: 'ZEO|reserva|1400000.00' })
})

test('sin permiso no consulta nada', () => {
  const pedidos = montar({ permisos: [] })
  expect(screen.getByText(/necesitas un permiso especial/)).toBeInTheDocument()
  expect(pedidos).toHaveLength(0)
})

test('sin acceso a la empresa elegida arriba no muestra sus cifras', async () => {
  const pedidos = montar({ empresa: 'JB', empresas: [EMPRESAS[0]] })
  expect(await screen.findByText('Sin acceso a este contribuyente')).toBeInTheDocument()
  expect(pedidos.some((p) => p.url.includes('/tablero/'))).toBe(false)
})
