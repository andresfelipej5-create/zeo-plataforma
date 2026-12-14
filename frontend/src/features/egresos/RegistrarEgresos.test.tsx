import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import type { FacturaDian } from '../facturacion/types'
import { RegistrarEgresos } from './RegistrarEgresos'
import type { FacturaEgreso, FilaCompra, LecturaCompras } from './types'
import { VistaFacturasPorPagar } from './VistaFacturasPorPagar'

// Datos INVENTADOS (CLAUDE.md §6).
function factura(numero: string): FacturaDian {
  return {
    numero,
    cufe: `cufe-${numero}`,
    ambiente: '1',
    tipo_factura: '01',
    fecha_emision: '2026-10-01',
    hora_emision: '10:00:00-05:00',
    fecha_vencimiento: '2026-10-31',
    dias_pago: 30,
    forma_pago: '2',
    medio_pago: '42',
    moneda: 'COP',
    emisor: { nit: '830777888', dv: '1', tipo_documento: '31', nombre: 'PROVEEDOR INVENTADO SAS', correo: '', telefono: '' },
    cliente: { nit: '900123456', dv: '8', tipo_documento: '31', nombre: 'ZEO DE PRUEBA', correo: '', telefono: '' },
    subtotal: '1000000.00',
    descuentos: '0.00',
    cargos: '0.00',
    anticipos: '0.00',
    iva: '190000.00',
    porcentaje_iva: '19.00',
    tarifas_iva: ['19.00'],
    otros_impuestos: [],
    total: '1190000.00',
    a_pagar: '1190000.00',
    retenciones: [],
    lineas: [],
    notas: [],
    resolucion: null,
    validacion: { validada: true, codigo: '02', mensaje: 'Documento validado', notificaciones: [] },
    archivo_xml: `${numero}.xml`,
    archivo_pdf: '',
  }
}

function fila(numero: string, categoria: number | null, nuevo: boolean): FilaCompra {
  return {
    clave: `cufe-${numero}`,
    archivo: `${numero}.xml`,
    estado: categoria ? 'LISTA' : 'ELEGIR',
    error: null,
    destino_sugerido: { tipo: 'EGRESO', categoria },
    factura: factura(numero),
    plataforma: {
      empresa: 'ZEO',
      proveedor: nuevo ? null : { id: 3, nombre: 'PROVEEDOR INVENTADO SAS' },
      crear_proveedor: nuevo ? { nombre: 'PROVEEDOR INVENTADO SAS', numero_documento: '830777888' } : null,
      numero,
      concepto: 'Licencia de software de prueba',
      total: '1190000.00',
      vencimiento: '2026-10-31',
      categoria_sugerida: categoria,
      categoria_costo_sugerida: null,
      ya_registrada: null,
    },
    bloqueos: [],
    avisos: [],
  }
}

const LOTE: LecturaCompras = {
  filas: [fila('FP1', 2, false), fila('FP2', null, true)],
  ignorados: [],
  resumen: { LISTA: 1, ELEGIR: 1, YA_REGISTRADA: 0, BLOQUEADA: 0, ERROR: 0 },
}

const CATEGORIAS = [
  { id: 1, codigo: 'IMPUESTOS', nombre: 'Impuestos', descripcion: '', es_gasto_fijo: false, orden: 1, activo: true },
  { id: 2, codigo: 'SERVICIOS', nombre: 'Servicios', descripcion: '', es_gasto_fijo: true, orden: 2, activo: true },
]

const PENDIENTE: FacturaEgreso = {
  id: 7,
  empresa: 'ZEO',
  proveedor: 3,
  proveedor_nombre: 'PROVEEDOR INVENTADO SAS',
  categoria: 2,
  categoria_nombre: 'Servicios',
  numero: 'FP1',
  cufe: 'cufe-FP1',
  fecha_emision: '2026-10-01',
  fecha_vencimiento: '2026-10-31',
  subtotal: '1000000.00',
  iva: '190000.00',
  total: '1190000.00',
  pagado: '0.00',
  saldo: '1190000.00',
  estado: 'VENCIDO',
  concepto: 'Licencia de software de prueba',
  notas: '',
  activo: true,
  creado_en: '2026-10-01T10:00:00-05:00',
}

function auth(permisos: string[]): EstadoAuth {
  return {
    usuario: {
      id: 1,
      username: 'mama',
      first_name: '',
      last_name: '',
      email: '',
      roles: ['Operación'],
      permisos,
      is_superuser: false,
    },
    cargando: false,
    iniciarSesion: async () => {},
    cerrarSesion: async () => {},
  }
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar(contenido: React.ReactNode, permisos = ['egresos.add_egreso', 'egresos.add_facturaegreso']) {
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/facturas-egreso/leer-dian/')) return responder(LOTE)
    if (url.includes('/facturas-egreso/registrar-dian/'))
      return responder({
        resultados: [
          { clave: 'cufe-FP1', archivo: 'FP1.xml', numero: 'FP1', id: 7, estado: 'REGISTRADA', mensaje: 'FP1 registrada.' },
        ],
      })
    if (url.includes('/facturas-egreso/')) return responder({ count: 1, next: null, previous: null, results: [PENDIENTE] })
    if (url.includes('/categorias-egreso/')) return responder(CATEGORIAS)
    if (url.includes('/categorias/')) return responder([{ id: 4, codigo: 'ASIST', nombre: 'Asistencia' }])
    if (url.includes('/egresos/') && opciones?.method === 'POST') return responder({ id: 9 }, 201)
    if (url.includes('/cuentas/') || url.includes('/gastos-fijos/')) return responder([])
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth(permisos)}>
        <EmpresaContext.Provider value={{ empresa: 'ZEO', setEmpresa: vi.fn() }}>{contenido}</EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return fetchFalso
}

afterEach(() => vi.unstubAllGlobals())

test('carga facturas de proveedores: propone la categoría, avisa el proveedor nuevo y registra', async () => {
  const fetchFalso = montar(<RegistrarEgresos empresaInicial="ZEO" onCerrar={vi.fn()} onListo={vi.fn()} />)
  await userEvent.upload(screen.getByLabelText('Archivos de las facturas de los proveedores'), [
    new File(['<xml/>'], 'FP1.xml', { type: 'text/xml' }),
    new File(['<xml/>'], 'FP2.xml', { type: 'text/xml' }),
  ])
  expect(await screen.findByText(/1 lista para registrar, 1 necesita que elijas la categoría/)).toBeInTheDocument()
  await waitFor(() => expect((screen.getByLabelText('Categoría de la factura FP1') as HTMLSelectElement).value).toBe('2'))
  expect(screen.getByText('La misma de la última vez con este proveedor.')).toBeInTheDocument()
  expect(screen.getByText(/Al registrar se crea el proveedor/)).toBeInTheDocument()
  expect(screen.getByLabelText('Registrar FP1')).toBeChecked()
  expect(screen.getByLabelText('Registrar FP2')).not.toBeChecked()

  // Elegir la categoría de la segunda la marca para registrar.
  await userEvent.selectOptions(screen.getByLabelText('Categoría de la factura FP2'), '1')
  expect(screen.getByLabelText('Registrar FP2')).toBeChecked()

  // Si es el costo de un trabajo, falta elegir el trabajo: deja de estar marcada.
  await userEvent.selectOptions(screen.getByLabelText('¿De qué es la factura FP2?'), 'COSTO')
  expect(screen.getByLabelText('Registrar FP2')).not.toBeChecked()
  expect(screen.getByLabelText('Registrar FP2')).toBeDisabled()
  await userEvent.selectOptions(screen.getByLabelText('¿De qué es la factura FP2?'), 'EGRESO')
  await userEvent.selectOptions(screen.getByLabelText('Categoría de la factura FP2'), '1')

  await userEvent.click(screen.getByRole('button', { name: 'Registrar 2 facturas' }))
  expect(await screen.findByText('FP1 registrada.')).toBeInTheDocument()
  const envio = fetchFalso.mock.calls.find(([u]) => u.includes('/registrar-dian/')) as unknown as [string, RequestInit]
  expect(JSON.parse(String((envio[1].body as FormData).get('elecciones')))).toEqual({
    'cufe-FP1': { tipo: 'EGRESO', categoria: 2 },
    'cufe-FP2': { tipo: 'EGRESO', categoria: 1 },
  })
})

test('sin factura se registra a mano con el formulario de siempre', async () => {
  montar(<RegistrarEgresos empresaInicial="ZEO" onCerrar={vi.fn()} onListo={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: 'Registrarlo a mano' }))
  expect(await screen.findByRole('dialog', { name: 'Registrar un egreso' })).toBeInTheDocument()
})

test('pagar una factura con retención: el valor que sale se ajusta solo', async () => {
  const fetchFalso = montar(<VistaFacturasPorPagar empresa="ZEO" onListo={vi.fn()} />)
  await userEvent.click(await screen.findByText('PROVEEDOR INVENTADO SAS'))
  const panel = await screen.findByRole('dialog', { name: 'Registrar el pago' })
  expect(within(panel).getByLabelText(/Valor que salió/)).toHaveValue('1.190.000')
  await userEvent.type(within(panel).getByLabelText(/Retención que se le hizo/), '40000')
  expect(within(panel).getByLabelText(/Valor que salió/)).toHaveValue('1.150.000')
  await userEvent.click(within(panel).getByRole('button', { name: 'Registrar egreso' }))
  await waitFor(() => expect(fetchFalso.mock.calls.some(([u, o]) => u.includes('/egresos/') && o?.method === 'POST')).toBe(true))
  const pago = fetchFalso.mock.calls.find(([u, o]) => u.includes('/egresos/') && o?.method === 'POST')!
  expect(JSON.parse(String(pago[1]!.body))).toMatchObject({ factura: 7, retencion: '40000.00', valor: '1150000.00', empresa: 'ZEO' })
})
