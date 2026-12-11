import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { CarteraPage } from './CarteraPage'

const VER = [
  'facturacion.view_documentocobro',
  'recaudos.view_recaudo',
  'costos.view_costoproyecto',
  'costos.view_pagoproveedor',
]

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: { id: 1, username: 'mama', first_name: '', last_name: '', email: '', roles: [], permisos, is_superuser: false },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

const TOT = {
  saldo: '1190000.00',
  total: '1190000.00',
  pagado: '0.00',
  vencido: '1190000.00',
  por_vencer: '0.00',
  al_dia: '0.00',
  sin_fecha: '0.00',
  cantidad: 1,
  vencidos: 1,
  terceros: 1,
}
const EDADES = [
  { codigo: 'AL_DIA', etiqueta: 'Al día', saldo: '0.00', cantidad: 0 },
  { codigo: '1_30', etiqueta: '1 a 30 días', saldo: '0.00', cantidad: 0 },
  { codigo: '31_60', etiqueta: '31 a 60 días', saldo: '0.00', cantidad: 0 },
  { codigo: '61_90', etiqueta: '61 a 90 días', saldo: '0.00', cantidad: 0 },
  { codigo: 'MAS_90', etiqueta: 'Más de 90 días', saldo: '1190000.00', cantidad: 1 },
]
const TERCERO = {
  tercero: 7,
  nombre: 'CLIENTE ACME',
  saldo: '1190000.00',
  vencido: '1190000.00',
  documentos: 1,
  dias_max: 100,
  antiguedad_max: 130,
  proximo_vencimiento: '2026-08-29',
}
const RESUMEN = {
  hoy: '2026-12-07',
  dias_por_vencer: 7,
  cobrar: { totales: TOT, edades: EDADES, top: [TERCERO] },
  pagar: { totales: { ...TOT, saldo: '200000.00', vencido: '0.00', al_dia: '200000.00' }, edades: EDADES, top: [] },
  neto: '990000.00',
  flujo: ['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].map((mes, i) => ({
    mes,
    facturado: '0.00',
    recaudado: String(i * 100000),
    costos: '0.00',
    pagado: '50000.00',
  })),
  proyeccion: { dias: 30, entra: '1190000.00', sale: '200000.00', neto: '990000.00' },
  alertas: [
    { nivel: 'peligro', lado: 'COBRAR', texto: '1 documento lleva más de 90 días sin pagarse', cantidad: 1, valor: '1190000.00', filtro: { rango: 'MAS_90' } },
  ],
}
const OBLIGACION = {
  lado: 'COBRAR',
  id: 31,
  empresa: 'ZEO',
  documento: 'ZEO124',
  descripcion: 'Fotos',
  tercero: 7,
  tercero_nombre: 'CLIENTE ACME',
  proyecto: 8,
  proyecto_referencia: 'MARCA X',
  fecha: '2026-07-30',
  vencimiento: '2026-08-29',
  total: '1190000.00',
  pagado: '0.00',
  saldo: '1190000.00',
  estado: 'VENCIDO',
  dias: 100,
  rango: 'MAS_90',
  antiguedad: 130,
}
const LADO = { hoy: '2026-12-07', dias_por_vencer: 7, totales: TOT, edades: EDADES, terceros: [TERCERO], items: [OBLIGACION] }
/** Por pagar con una factura de proveedor de Egresos (E10-4): no es de un trabajo. */
const FACTURA_EGRESO = {
  ...OBLIGACION,
  lado: 'PAGAR',
  origen: 'EGRESO',
  id: 31, // el mismo id que un costo: la clave de la fila incluye el origen
  documento: 'FS1',
  descripcion: 'Licencia de software',
  tercero: 9,
  tercero_nombre: 'SOFTWARE INVENTADO',
  proyecto: null,
  proyecto_referencia: 'Servicios',
}
const LADO_PAGAR = { ...LADO, terceros: [{ ...TERCERO, tercero: 9, nombre: 'SOFTWARE INVENTADO' }], items: [FACTURA_EGRESO] }
/** Un costo que el Excel daba por pagado sin un pago que lo pruebe (B-9): va aparte en Por pagar. */
const COSTO_POR_CONFIRMAR = {
  ...OBLIGACION,
  lado: 'PAGAR',
  origen: 'COSTO',
  id: 44,
  documento: '',
  descripcion: 'Asistencia · Luces',
  tercero: 5,
  tercero_nombre: 'LUCES DEL SUR',
  saldo: '300000.00',
  total: '300000.00',
  por_confirmar: true,
}
const LADO_POR_CONFIRMAR = {
  ...LADO,
  totales: { ...TOT, por_confirmar: '300000.00', por_confirmar_cantidad: 1 },
  terceros: [],
  items: [COSTO_POR_CONFIRMAR],
}
/** Trabajo del cliente sin factura, cobrable en efectivo o canje (T-48). */
const SIN_DOCUMENTO = [
  {
    id: 40,
    empresa_codigo: 'ZEO',
    referencia: 'MARCA Y',
    descripcion: 'Fotos producto',
    anio: 2026,
    mes: 10,
    estado: 'REALIZADO',
    valor_neto: '500000.00',
    cobrado: '0.00',
    saldo: '500000.00',
  },
]
let ladoPagar: unknown = LADO_PAGAR
const FACTURA = {
  id: 31,
  empresa: 'ZEO',
  proveedor: 9,
  proveedor_nombre: 'SOFTWARE INVENTADO',
  categoria: 2,
  categoria_nombre: 'Servicios',
  numero: 'FS1',
  cufe: '',
  fecha_emision: '2026-07-30',
  fecha_vencimiento: '2026-08-29',
  subtotal: '1000000.00',
  iva: '190000.00',
  total: '1190000.00',
  pagado: '0.00',
  saldo: '1190000.00',
  estado: 'VENCIDO',
  concepto: 'Licencia de software',
  notas: '',
  activo: true,
  creado_en: 'x',
}
const CXC = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      id: 31,
      empresa_codigo: 'ZEO',
      proyecto: 8,
      proyecto_referencia: 'MARCA X',
      proyecto_descripcion: 'Fotos',
      cliente: 7,
      cliente_nombre: 'CLIENTE ACME',
      tipo: 'FACTURA',
      tipo_nombre: 'Factura electrónica',
      numero: 'ZEO124',
      estado: 'EMITIDO',
      estado_nombre: 'Emitido',
      fecha_emision: '2026-07-30',
      dias_pago: 30,
      fecha_vencimiento: '2026-08-29',
      subtotal: '1000000.00',
      valor_iva: '190000.00',
      total: '1190000.00',
      rte_fte_esperada: '40000.00',
      rte_ica_esperada: '9660.00',
      cufe: '',
      notas: '',
      creado_en: 'x',
      recibido: '0.00',
      retenido: '0.00',
      saldo: '1190000.00',
      estado_pago: 'VENCIDO',
      dias: 100,
      rango: 'MAS_90',
      sugerencia: { saldo: '1190000.00', valor_aplicado: '1140340.00', retencion_fuente: '40000.00', retencion_ica: '9660.00' },
    },
  ],
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar(permisos: string[], ruta = '/cartera') {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/cartera/resumen/')) return responder(RESUMEN)
    if (url.includes('/cartera/por-cobrar/')) return responder(LADO)
    if (url.includes('/cartera/por-pagar/')) return responder(ladoPagar)
    if (url.includes('/facturas-egreso/31/')) return responder(FACTURA)
    if (url.includes('/categorias-egreso/') || url.includes('/gastos-fijos/')) return responder([])
    if (url.includes('/cartera/movimientos/'))
      return responder({ hoy: '2026-12-07', lado: 'COBRAR', obligacion: {}, movimientos: [] })
    if (url.includes('/recaudos/') && opciones?.method === 'POST') return responder({ id: 1 }, 201)
    if (url.includes('/cuentas-por-cobrar/trabajos-sin-documento/')) return responder(SIN_DOCUMENTO)
    if (url.includes('/costos/') && url.includes('/confirmar-deuda/')) return responder({ id: 9, por_confirmar: false })
    if (url.includes('/cuentas-por-cobrar/')) return responder(CXC)
    if (url.includes('/cuentas/')) return responder([{ id: 1, codigo: 'BC', nombre: 'Bancolombia', entidad: '', activo: true }])
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth(permisos)}>
        <EmpresaContext.Provider value={{ empresa: 'AMBAS', setEmpresa: vi.fn() }}>
          <MemoryRouter initialEntries={[ruta]}>
            <CarteraPage />
          </MemoryRouter>
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

afterEach(() => {
  vi.unstubAllGlobals()
  ladoPagar = LADO_PAGAR
})

describe('CarteraPage', () => {
  it('resumen: habla, muestra las cifras y una alerta lleva al detalle filtrado', async () => {
    const fetchFalso = montar(VER)
    expect(await screen.findByText(/Le deben \$\s?1\.190\.000 y usted debe \$\s?200\.000/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Diferencia' })).toHaveTextContent(/990\.000/)
    // El gráfico tiene su tabla con las cifras (no depende solo del color).
    expect(screen.getByText('Ver las cifras en tabla')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /más de 90 días sin pagarse/ }))
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringMatching(/\/cartera\/por-cobrar\/\?.*rango=MAS_90/), expect.anything()),
    )
    expect(await screen.findByRole('tab', { name: 'Por cobrar', selected: true })).toBeInTheDocument()
  })

  it('por cobrar: tocar un cliente del ranking filtra todo', async () => {
    const fetchFalso = montar(VER, '/cartera?vista=cobrar')
    const ranking = await screen.findByRole('list', { name: 'Ranking de clientes' })
    await userEvent.click(within(ranking).getByRole('button', { name: /CLIENTE ACME/ }))
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringMatching(/\/cartera\/por-cobrar\/\?.*cliente=7/), expect.anything()),
    )
    expect(screen.getByRole('button', { name: 'Quitar filtro: CLIENTE ACME' })).toBeInTheDocument()
    expect(screen.getByText('ZEO124')).toBeInTheDocument()
    expect(screen.getAllByText('Venció hace 100 días').length).toBeGreaterThan(0)
  })

  it('registrar un pago: propone dinero y retenciones; el valor recibido lo calcula el servidor', async () => {
    const fetchFalso = montar([...VER, 'recaudos.add_recaudo'], '/cartera?vista=cobrar')
    await userEvent.click(await screen.findByText('ZEO124'))
    const movimientos = await screen.findByRole('dialog', { name: /ZEO124/ })
    await userEvent.click(within(movimientos).getByRole('button', { name: 'Registrar pago del cliente' }))

    const panel = await screen.findByRole('dialog', { name: 'Pago de CLIENTE ACME' })
    // La factura viene marcada con la sugerencia.
    expect(await within(panel).findByLabelText('Dinero que entró')).toHaveValue('1.140.340')
    expect(within(panel).getByLabelText('Retención en la fuente')).toHaveValue('40.000')
    // Sin cuenta no deja registrar.
    expect(within(panel).getByRole('button', { name: 'Registrar el pago' })).toBeDisabled()
    await userEvent.selectOptions(within(panel).getByLabelText(/¿A qué cuenta entró\?/), '1')
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))

    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringContaining('/recaudos/'), expect.objectContaining({ method: 'POST' })),
    )
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/recaudos/') && o?.method === 'POST')!
    const cuerpo = JSON.parse(String(llamada[1]!.body))
    expect(cuerpo).toMatchObject({ cliente: 7, cuenta: 1 })
    expect(cuerpo.aplicaciones).toEqual([
      {
        documento: 31,
        valor_aplicado: '1140340.00',
        retencion_fuente: '40000.00',
        retencion_ica: '9660.00',
        otras_deducciones: '0',
      },
    ])
    expect(cuerpo).not.toHaveProperty('valor_recibido')
    expect(await screen.findByText(/Listo: se registró el pago de/)).toBeInTheDocument()
  })

  it('por pagar: una factura de Egresos se ve como gasto de la empresa y se paga con un egreso', async () => {
    const fetchFalso = montar([...VER, 'egresos.add_egreso'], '/cartera?vista=pagar')
    expect(await screen.findByText(/Gasto de la empresa · Servicios/)).toBeInTheDocument()
    await userEvent.click(screen.getByText('Licencia de software'))
    const movimientos = await screen.findByRole('dialog', { name: /Licencia de software/ })
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringMatching(/\/cartera\/movimientos\/\?.*origen=EGRESO/), expect.anything()),
    )
    expect(within(movimientos).getByRole('link', { name: 'Ver en Egresos' })).toBeInTheDocument()
    await userEvent.click(within(movimientos).getByRole('button', { name: 'Pagar' }))
    const pago = await screen.findByRole('dialog', { name: 'Registrar el pago' })
    expect(await within(pago).findByLabelText(/Valor que salió/)).toHaveValue('1.190.000')
  })

  it('cobro sin factura desde la factura del cliente: efectivo a un trabajo sin documento', async () => {
    const fetchFalso = montar([...VER, 'recaudos.add_recaudo'], '/cartera?vista=cobrar')
    await userEvent.click(await screen.findByText('ZEO124'))
    const movimientos = await screen.findByRole('dialog', { name: /ZEO124/ })
    await userEvent.click(within(movimientos).getByRole('button', { name: 'Registrar pago del cliente' }))
    const panel = await screen.findByRole('dialog', { name: 'Pago de CLIENTE ACME' })
    await within(panel).findByLabelText('Dinero que entró')
    // Se quita la factura y se cobra el trabajo sin factura.
    await userEvent.click(within(panel).getByRole('checkbox', { name: /ZEO124/ }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Cobrar un trabajo sin factura (1)' }))
    await userEvent.click(within(panel).getByRole('checkbox', { name: 'Cobrar MARCA Y' }))
    await userEvent.selectOptions(within(panel).getByLabelText('¿Cómo pagó?'), 'EFECTIVO')
    expect(within(panel).queryByLabelText(/¿A qué cuenta entró\?/)).not.toBeInTheDocument()
    expect(within(panel).getByText(/en efectivo a/)).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Registrar el pago' }))

    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(expect.stringContaining('/recaudos/'), expect.objectContaining({ method: 'POST' })),
    )
    const llamada = fetchFalso.mock.calls.find(([u, o]) => u.includes('/recaudos/') && o?.method === 'POST')!
    const cuerpo = JSON.parse(String(llamada[1]!.body))
    expect(cuerpo).toMatchObject({ cliente: 7, medio: 'EFECTIVO', cuenta: null })
    expect(cuerpo.aplicaciones).toEqual([{ proyecto: 40, valor_aplicado: '500000.00' }])
  })

  it('por pagar: lo «por confirmar» va aparte y se resuelve con «se le sigue debiendo»', async () => {
    ladoPagar = LADO_POR_CONFIRMAR
    const fetchFalso = montar([...VER, 'costos.change_costoproyecto', 'costos.add_pagoproveedor'], '/cartera?vista=pagar')
    expect(await screen.findByText(/1 costo por confirmar/)).toBeInTheDocument()
    expect(screen.getByText('Por confirmar')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Asistencia · Luces'))
    const panel = await screen.findByRole('dialog', { name: /Asistencia · Luces/ })
    expect(within(panel).getByRole('button', { name: 'Sí: registrar el pago' })).toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Pagar' })).not.toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'No: se le sigue debiendo' }))
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(
        expect.stringContaining('/costos/44/confirmar-deuda/'),
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    expect(await screen.findByText(/vuelve a lo que se debe/)).toBeInTheDocument()
  })

  it('anular una factura: se puede decir cuál la reemplaza', async () => {
    const fetchFalso = montar([...VER, 'facturacion.delete_documentocobro'], '/cartera?vista=cobrar')
    await userEvent.click(await screen.findByText('ZEO124'))
    const movimientos = await screen.findByRole('dialog', { name: /ZEO124/ })
    await userEvent.click(within(movimientos).getByRole('button', { name: 'Anular esta factura' }))
    const dialogo = await screen.findByRole('dialog', { name: '¿Anular ZEO124?' })
    // La única factura del cliente es esta misma: no hay reemplazo que ofrecer.
    expect(within(dialogo).queryByLabelText(/¿Otra factura la reemplaza\?/)).not.toBeInTheDocument()
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Sí, anularla' }))
    await waitFor(() =>
      expect(fetchFalso).toHaveBeenCalledWith(
        expect.stringContaining('/cuentas-por-cobrar/31/anular/'),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ reemplazado_por: null }) }),
      ),
    )
  })

  it('sin permiso de proveedores no ve «Por pagar» ni el resumen', async () => {
    montar(['facturacion.view_documentocobro', 'recaudos.view_recaudo'])
    expect(await screen.findByText(/El resumen necesita permiso/)).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Por pagar' })).not.toBeInTheDocument()
  })
})
