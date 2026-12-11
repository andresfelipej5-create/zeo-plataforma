import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { FacturacionPage } from './FacturacionPage'
import { CLAVE_CUENTA_RECAUDO } from './PagoFactura'
import type { CuentaPorCobrar } from './types'

const PERMISOS = [
  'facturacion.view_documentocobro',
  'facturacion.add_documentocobro',
  'facturacion.delete_documentocobro',
  'recaudos.add_recaudo',
]

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: { id: 1, username: 'mama', first_name: '', last_name: '', email: '', roles: [], permisos, is_superuser: false },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

/** Facturas inventadas (nunca datos reales). */
function factura(id: number, cambios: Partial<CuentaPorCobrar>): CuentaPorCobrar {
  return {
    id,
    empresa_codigo: 'ZEO',
    proyecto: 80 + id,
    proyecto_referencia: `CAMPAÑA ${id}`,
    proyecto_descripcion: 'Fotos de producto',
    cliente: 7,
    cliente_nombre: 'CLIENTE ACME',
    tipo: 'FACTURA',
    tipo_nombre: 'Factura electrónica',
    numero: `ZEO10${id}`,
    estado: 'EMITIDO',
    estado_nombre: 'Emitido',
    fecha_emision: '2026-12-01',
    dias_pago: 30,
    fecha_vencimiento: '2026-12-31',
    subtotal: '1000000.00',
    valor_iva: '190000.00',
    total: '1190000.00',
    rte_fte_esperada: '40000.00',
    rte_ica_esperada: '9660.00',
    reparto: [],
    cufe: '',
    notas: '',
    creado_en: '2026-12-01T10:00:00Z',
    recibido: '0.00',
    retenido: '0.00',
    saldo: '1190000.00',
    estado_pago: 'AL_DIA',
    dias: -20,
    rango: 'AL_DIA',
    sugerencia: null,
    ...cambios,
  }
}

const PENDIENTE = factura(1, {
  sugerencia: { saldo: '1190000.00', valor_aplicado: '1140340.00', retencion_fuente: '40000.00', retencion_ica: '9660.00' },
})
const ABONADA = factura(2, { recibido: '500000.00', saldo: '690000.00', estado_pago: 'POR_VENCER', dias: -3 })
const VENCIDA = factura(3, { total: '595000.00', saldo: '595000.00', estado_pago: 'VENCIDO', dias: 12, rango: '1_30' })
const PAGADA = factura(4, { recibido: '1190000.00', saldo: '0.00', estado_pago: 'PAGADO', rango: null })
const TODAS = [PENDIENTE, ABONADA, VENCIDA, PAGADA]

const MOVIMIENTOS = {
  hoy: '2026-12-11',
  lado: 'COBRAR',
  obligacion: {},
  movimientos: [
    { id: 5, fecha: '2026-12-05', valor: '500000.00', retenciones: '0.00', cuenta: 'Cuenta de ahorros', referencia: 'TR-1', activo: true, saldo_despues: '690000.00' },
  ],
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar() {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/recaudos/') && opciones?.method === 'POST') return responder({ id: 1 }, 201)
    const detalle = url.match(/\/cuentas-por-cobrar\/(\d+)\//)
    if (detalle) return responder({ ...TODAS.find((d) => d.id === Number(detalle[1])), pagos: [] })
    if (url.includes('/cuentas-por-cobrar/')) return responder({ count: TODAS.length, next: null, previous: null, results: TODAS })
    if (url.includes('/cartera/movimientos/'))
      return responder(url.includes('id=2') ? MOVIMIENTOS : { ...MOVIMIENTOS, movimientos: [] })
    if (url.includes('/cuentas/')) return responder([{ id: 1, codigo: 'CA', nombre: 'Cuenta de ahorros', entidad: '', activo: true }])
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth(PERMISOS)}>
        <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: vi.fn() }}>
          <MemoryRouter initialEntries={['/facturacion']}>
            <FacturacionPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

const fila = (numero: string) => screen.getByText(numero).closest('tr') as HTMLElement

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('FacturacionPage (T-64)', () => {
  it('cada factura muestra su estado de un vistazo y el botón de pago solo si falta algo', async () => {
    montar()
    await screen.findByText('ZEO101')
    expect(within(fila('ZEO101')).getByText('Pendiente')).toBeInTheDocument()
    expect(within(fila('ZEO102')).getByText('Abonada')).toBeInTheDocument()
    expect(within(fila('ZEO102')).getByText('Vence en 3 días')).toBeInTheDocument()
    expect(within(fila('ZEO103')).getByText('Vencida')).toBeInTheDocument()
    expect(within(fila('ZEO103')).getByText('Venció hace 12 días')).toBeInTheDocument()
    expect(within(fila('ZEO104')).getByText('Pagada')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar pago de ZEO101' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar pago de ZEO104' })).not.toBeInTheDocument()
  })

  it('tocar una fila abre el detalle completo al lado, sin salir de la lista', async () => {
    montar()
    await userEvent.click(await screen.findByText('ZEO102'))
    const panel = await screen.findByRole('dialog', { name: 'ZEO102' })
    expect(within(panel).getByRole('region', { name: 'Valores e impuestos' })).toHaveTextContent(/Subtotal \(antes de IVA\)\$\s?1\.000\.000/)
    expect(within(panel).getByRole('region', { name: 'Valores e impuestos' })).toHaveTextContent(/IVA\$\s?190\.000/)
    expect(within(panel).getByRole('link', { name: 'CLIENTE ACME' })).toHaveAttribute('href', '/clientes/7')
    expect(within(panel).getByRole('link', { name: 'CAMPAÑA 2' })).toHaveAttribute('href', '/proyectos/82')
    expect(await within(panel).findByText(/quedó \$\s?690\.000/)).toBeInTheDocument()
    expect(within(panel).getByText('42 % cobrado')).toBeInTheDocument()
    // La lista sigue ahí detrás.
    expect(screen.getByText('ZEO101')).toBeInTheDocument()
  })

  it('con el teclado: Enter sobre una fila abre su detalle', async () => {
    montar()
    await screen.findByText('ZEO103')
    fila('ZEO103').focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByRole('dialog', { name: 'ZEO103' })).toBeInTheDocument()
  })

  it('registrar pago desde la fila: llega lleno con lo sugerido, guarda y muestra el saldo nuevo', async () => {
    const fetchFalso = montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar pago de ZEO101' }))
    const panel = await screen.findByRole('dialog', { name: 'Registrar pago · ZEO101' })
    // Las retenciones que el cliente suele descontar ya vienen puestas; la única cuenta queda elegida.
    expect(within(panel).getByLabelText('Retención en la fuente')).toBeInTheDocument()
    await waitFor(() => expect(within(panel).getByLabelText(/¿A qué cuenta entró\?/)).toHaveValue('1'))
    expect(within(panel).getByText(/queda pagada/)).toBeInTheDocument()

    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringContaining('/recaudos/'), expect.objectContaining({ method: 'POST' })),
    )
    const llamada = fetchFalso.mock.calls.find(([url, o]) => url.includes('/recaudos/') && o?.method === 'POST')!
    const cuerpo = JSON.parse(String(llamada[1]!.body))
    expect(cuerpo).toMatchObject({
      cliente: 7,
      medio: 'BANCO',
      cuenta: 1,
      aplicaciones: [
        { documento: 1, valor_aplicado: '1140340.00', retencion_fuente: '40000.00', retencion_ica: '9660.00', otras_deducciones: '0' },
      ],
    })
    expect(cuerpo.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    // Vuelve al detalle con la confirmación, sin cerrar ni recargar.
    expect(await screen.findByRole('dialog', { name: 'ZEO101' })).toBeInTheDocument()
    expect(screen.getByText(/Pago registrado: entraron \$\s?1\.140\.340 y el cliente retuvo \$\s?49\.660\. ZEO101 quedó pagada\./)).toBeInTheDocument()
    expect(localStorage.getItem(CLAVE_CUENTA_RECAUDO)).toBe('1')
  })

  it('valida con mensajes claros y no guarda si el valor pasa lo que falta', async () => {
    const fetchFalso = montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar pago de ZEO103' }))
    const panel = await screen.findByRole('dialog', { name: 'Registrar pago · ZEO103' })
    const valor = within(panel).getByLabelText('¿Cuánto dinero entró?')
    await userEvent.clear(valor)
    await userEvent.type(valor, '900000')
    await userEvent.click(within(panel).getByRole('radio', { name: 'Efectivo' }))
    expect(within(panel).queryByLabelText(/¿A qué cuenta entró\?/)).not.toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))
    expect(within(panel).getByText(/Suma \$\s?900\.000 y solo faltan \$\s?595\.000 por cobrar\./)).toBeInTheDocument()
    expect(valor).toHaveAttribute('aria-invalid', 'true')
    expect(fetchFalso.mock.calls.some(([url, o]) => url.includes('/recaudos/') && o?.method === 'POST')).toBe(false)
  })

  it('filtro rápido por estado: «Vencidas» pide lo que tiene saldo y muestra solo las vencidas', async () => {
    const fetchFalso = montar()
    await screen.findByText('ZEO101')
    await userEvent.click(screen.getByRole('button', { name: 'Vencidas' }))
    expect(screen.getByRole('button', { name: 'Vencidas' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringMatching(/con_saldo=true.*page_size=200|page_size=200.*con_saldo=true/), expect.anything()),
    )
    await waitFor(() => expect(screen.queryByText('ZEO101')).not.toBeInTheDocument())
    expect(screen.getByText('ZEO103')).toBeInTheDocument()
    expect(screen.queryByText('ZEO104')).not.toBeInTheDocument()
  })
})
