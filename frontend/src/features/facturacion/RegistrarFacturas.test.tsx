import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { RegistrarFacturas } from './RegistrarFacturas'
import type { FacturaDian, FilaLote, LecturaDian, LecturaLote } from './types'

// Datos INVENTADOS (CLAUDE.md §6).
function factura(numero: string, subtotal: string): FacturaDian {
  return {
    numero,
    cufe: `cufe-${numero}`,
    ambiente: '1',
    tipo_factura: '01',
    fecha_emision: '2026-09-01',
    hora_emision: '10:00:00-05:00',
    fecha_vencimiento: '2026-10-01',
    dias_pago: 30,
    forma_pago: '2',
    medio_pago: '42',
    moneda: 'COP',
    emisor: { nit: '900123456', dv: '1', tipo_documento: '31', nombre: 'EMISOR DE PRUEBA', correo: '', telefono: '' },
    cliente: { nit: '800111222', dv: '7', tipo_documento: '31', nombre: 'CLIENTE INVENTADO SAS', correo: 'facturas@inventado.test', telefono: '3000000000' },
    subtotal,
    descuentos: '0.00',
    cargos: '0.00',
    anticipos: '0.00',
    iva: '0.00',
    porcentaje_iva: '19.00',
    tarifas_iva: ['19.00'],
    otros_impuestos: [],
    total: subtotal,
    a_pagar: subtotal,
    retenciones: [],
    lineas: [],
    notas: [],
    resolucion: null,
    validacion: { validada: true, codigo: '02', mensaje: 'Documento validado', notificaciones: [] },
    archivo_xml: `${numero}.xml`,
    archivo_pdf: '',
  }
}

function lectura(numero: string, subtotal: string, proyectos: LecturaDian['plataforma']['proyectos']): LecturaDian {
  return {
    factura: factura(numero, subtotal),
    plataforma: {
      empresa: 'ZEO',
      cliente: { id: 9, nombre: 'CLIENTE INVENTADO SAS' },
      proyectos,
      numero,
      ya_registrada: null,
      iva_calculado: '0.00',
      iva_a_registrar: '0.00',
      total_calculado: subtotal,
      crear: null,
    },
    bloqueos: [],
    avisos: [],
  }
}

const PROYECTO = {
  id: 5,
  nombre: 'CLIENTE INVENTADO SAS · MARCA 1',
  referencia: 'MARCA 1',
  fecha_inicio: '2026-08-20',
  valor_neto: '1000000.00',
  facturado: '0.00',
  por_facturar: '1000000.00',
}

const FILAS: FilaLote[] = [
  {
    clave: 'cufe-ZEO401',
    archivo: 'fv401.zip/ZEO401.xml',
    estado: 'LISTA',
    error: null,
    proyecto_sugerido: 5,
    ...lectura('ZEO401', '1000000.00', [{ ...PROYECTO, coincide: true }]),
  },
  {
    clave: 'cufe-ZEO402',
    archivo: 'ZEO402.xml',
    estado: 'ELEGIR',
    error: null,
    proyecto_sugerido: null,
    ...lectura('ZEO402', '250000.00', [{ ...PROYECTO, coincide: false }]),
  },
  { clave: 'roto.xml#error', archivo: 'roto.xml', estado: 'ERROR', error: 'El XML está dañado o incompleto.' },
]

const LOTE: LecturaLote = {
  filas: FILAS,
  ignorados: ['fv401.zip/ZEO401.pdf'],
  resumen: { LISTA: 1, ELEGIR: 1, YA_REGISTRADA: 0, BLOQUEADA: 0, ERROR: 1 },
}

const CALCULO = {
  tipo: 'FACTURA',
  tipo_nombre: 'Factura electrónica',
  valor_iva: '47500.00',
  total: '297500.00',
  dias_pago: 30,
  plazo_por_defecto: false,
  fecha_vencimiento: '2026-10-01',
  rte_fte_esperada: '10000.00',
  rte_ica_esperada: '2415.00',
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'mama',
    first_name: '',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: ['facturacion.add_documentocobro', 'terceros.add_cliente', 'proyectos.add_proyecto'],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

/** lotes: lo que responde cada lectura, en orden (la última se repite). */
function montar(lotes: LecturaLote[] = [LOTE]) {
  const onListo = vi.fn()
  let lectura = 0
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/leer-dian-lote/')) return responder(lotes[Math.min(lectura++, lotes.length - 1)])
    if (url.includes('/registrar-dian-lote/'))
      return responder({
        resultados: [
          {
            clave: 'cufe-ZEO401',
            archivo: 'fv401.zip/ZEO401.xml',
            numero: 'ZEO401',
            estado: 'REGISTRADA',
            mensaje: 'Factura ZEO401 registrada.',
            documento: 1,
          },
        ],
      })
    if (url.includes('/documentos-cobro/calcular/')) return responder(CALCULO)
    if (url.endsWith('/documentos-cobro/') && opciones?.method === 'POST')
      return responder({ id: 2, numero: 'ZEO402', total: '297500.00', fecha_vencimiento: '2026-10-01' }, 201)
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={AUTH}>
        <EmpresaContext.Provider value={{ empresa: 'ZEO', setEmpresa: vi.fn() }}>
          <RegistrarFacturas onCerrar={vi.fn()} onListo={onListo} />
        </EmpresaContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return { fetchFalso, onListo }
}

async function cargar() {
  await userEvent.upload(screen.getByLabelText('Archivos de las facturas de la DIAN'), [
    new File(['zip'], 'fv401.zip', { type: 'application/zip' }),
    new File(['<xml/>'], 'ZEO402.xml', { type: 'text/xml' }),
  ])
}

afterEach(() => vi.unstubAllGlobals())

test('un solo botón: carga varios archivos, sugiere el trabajo y registra las elegidas', async () => {
  const { fetchFalso } = montar()
  expect(screen.getByText('Arrastra aquí las facturas de la DIAN')).toBeInTheDocument()
  await cargar()

  expect(await screen.findByText('Factura ZEO401')).toBeInTheDocument()
  expect(screen.getByText(/1 lista para registrar, 1 necesita que elijas el trabajo, 1 con problemas/)).toBeInTheDocument()
  expect(screen.getByText(/Se ignoró 1 archivo/)).toBeInTheDocument()
  expect(screen.getByText('El XML está dañado o incompleto.')).toBeInTheDocument()
  expect((screen.getByLabelText('Trabajo de la factura ZEO401') as HTMLSelectElement).value).toBe('5')
  expect(screen.getByLabelText('Registrar ZEO401')).toBeChecked()
  expect(screen.getByLabelText('Registrar ZEO402')).not.toBeChecked()

  // Los dos archivos se mandan juntos.
  const lectura = fetchFalso.mock.calls.find(([url]) => url.includes('/leer-dian-lote/')) as unknown as [string, RequestInit]
  expect((lectura[1].body as FormData).getAll('archivo')).toHaveLength(2)

  await userEvent.click(screen.getByRole('button', { name: 'Registrar 1 factura' }))
  expect(await screen.findByText('Factura ZEO401 registrada.')).toBeInTheDocument()
  const envio = fetchFalso.mock.calls.find(([url]) => url.includes('/registrar-dian-lote/')) as unknown as [string, RequestInit]
  const datos = envio[1].body as FormData
  expect(JSON.parse(String(datos.get('elecciones')))).toEqual({ 'cufe-ZEO401': 5 })
  expect(datos.getAll('archivo')).toHaveLength(2)
})

test('al elegir el trabajo de una factura, queda marcada para registrar', async () => {
  montar()
  await cargar()
  await userEvent.selectOptions(await screen.findByLabelText('Trabajo de la factura ZEO402'), '5')
  expect(screen.getByLabelText('Registrar ZEO402')).toBeChecked()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar 2 facturas' })).toBeEnabled())
})

test('«Ajustar en el formulario» abre la factura llena y al registrarla vuelve a la lista', async () => {
  const { fetchFalso } = montar()
  await cargar()
  const botones = await screen.findAllByRole('button', { name: 'Ajustar en el formulario' })
  await userEvent.click(botones[1])

  expect((await screen.findByLabelText(/Número de la factura/) as HTMLInputElement).value).toBe('ZEO402')
  const registrar = screen.getByRole('button', { name: 'Registrar' })
  await waitFor(() => expect(registrar).toBeEnabled())
  await userEvent.click(registrar)

  // Vuelve a la lista con esa factura registrada; ya no cuenta en el registro de todas.
  expect(await screen.findByText('Registrada')).toBeInTheDocument()
  expect(screen.getAllByText(/se registró ZEO402/).length).toBeGreaterThan(0)
  expect(screen.getByRole('button', { name: 'Registrar 1 factura' })).toBeEnabled()
  const envio = fetchFalso.mock.calls.find(([url, op]) => url.endsWith('/documentos-cobro/') && op?.method === 'POST')
  expect(JSON.parse(String(envio?.[1]?.body))).toMatchObject({ proyecto: 5, numero: 'ZEO402', cufe: 'cufe-ZEO402' })
})

test('sin archivo se puede escribir a mano', async () => {
  montar()
  await userEvent.click(screen.getByRole('button', { name: 'Escribirla a mano' }))
  expect(await screen.findByLabelText(/Número de la factura/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Archivo .zip o .xml de la factura de la DIAN')).not.toBeInTheDocument()
})

test('si falta el cliente, la factura queda lista y se crea todo al registrar', async () => {
  const base = lectura('ZEO500', '800000.00', [])
  const fila: FilaLote = {
    clave: 'cufe-ZEO500',
    archivo: 'ZEO500.xml',
    estado: 'LISTA',
    error: null,
    proyecto_sugerido: 'nuevo',
    ...base,
    plataforma: {
      ...base.plataforma,
      cliente: null,
      crear: { cliente: { nombre: 'CLIENTE INVENTADO SAS', numero_documento: '800111222' }, trabajo: true },
    },
  }
  const { fetchFalso } = montar([
    { filas: [fila], ignorados: [], resumen: { LISTA: 1, ELEGIR: 0, YA_REGISTRADA: 0, BLOQUEADA: 0, ERROR: 0 } },
  ])
  await userEvent.upload(screen.getByLabelText('Archivos de las facturas de la DIAN'), new File(['<xml/>'], 'ZEO500.xml'))

  expect(await screen.findByText(/Al registrar se crea/)).toHaveTextContent(
    'Al registrar se crea el cliente CLIENTE INVENTADO SAS (NIT 800111222) con los datos de la factura, y un trabajo de',
  )
  // Sin formularios ni trabajo que elegir: un clic.
  expect(screen.queryByLabelText('Trabajo de la factura ZEO500')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Ajustar en el formulario' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Registrar 1 factura' }))

  const envio = fetchFalso.mock.calls.find(([url]) => url.includes('/registrar-dian-lote/')) as unknown as [string, RequestInit]
  expect(JSON.parse(String((envio[1].body as FormData).get('elecciones')))).toEqual({ 'cufe-ZEO500': 'nuevo' })
})

test('se puede elegir un trabajo nuevo aunque el cliente tenga otros', async () => {
  montar()
  await cargar()
  await userEvent.selectOptions(await screen.findByLabelText('Trabajo de la factura ZEO402'), 'nuevo')
  expect(screen.getByLabelText('Registrar ZEO402')).toBeChecked()
})