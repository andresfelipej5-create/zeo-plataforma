import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { EmpresaContext } from '../empresa/EmpresaContext'
import { PanelDocumento } from './PanelDocumento'
import type { LecturaDian } from './types'

// Datos INVENTADOS (CLAUDE.md §6).
const LECTURA: LecturaDian = {
  factura: {
    numero: 'ZEO300',
    cufe: 'cufe-de-prueba',
    ambiente: '1',
    tipo_factura: '01',
    fecha_emision: '2026-09-01',
    hora_emision: '10:15:00-05:00',
    fecha_vencimiento: '2026-10-31',
    dias_pago: 60,
    forma_pago: '2',
    medio_pago: '42',
    moneda: 'COP',
    emisor: { nit: '900123456', dv: '1', tipo_documento: '31', nombre: 'EMISOR DE PRUEBA', correo: '', telefono: '' },
    cliente: { nit: '800111222', dv: '7', tipo_documento: '31', nombre: 'CLIENTE INVENTADO SAS', correo: 'facturas@inventado.test', telefono: '3000000000' },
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
    retenciones: [{ codigo: '06', nombre: 'ReteFuente', valor: '40000.00' }],
    lineas: [{ descripcion: 'Fotografía publicitaria', cantidad: '1', valor_unitario: '1000000.00', valor: '1000000.00' }],
    notas: ['Sesión de fotos de prueba'],
    resolucion: null,
    validacion: {
      validada: true,
      codigo: '02',
      mensaje: 'Documento validado',
      notificaciones: [{ codigo: 'RUT01', mensaje: 'Observación inventada de la DIAN' }],
    },
    archivo_xml: 'ad0900.xml',
    archivo_pdf: 'fv0900.pdf',
  },
  plataforma: {
    empresa: 'ZEO',
    cliente: { id: 9, nombre: 'CLIENTE INVENTADO SAS' },
    proyectos: [
      {
        id: 5,
        nombre: 'CLIENTE INVENTADO SAS · MARCA 1',
        referencia: 'MARCA 1',
        fecha_inicio: '2026-08-20',
        valor_neto: '1000000.00',
        facturado: '0.00',
        por_facturar: '1000000.00',
        coincide: true,
      },
      {
        id: 6,
        nombre: 'CLIENTE INVENTADO SAS · MARCA 2',
        referencia: 'MARCA 2',
        fecha_inicio: '2026-07-01',
        valor_neto: '3000000.00',
        facturado: '0.00',
        por_facturar: '3000000.00',
        coincide: false,
      },
    ],
    numero: 'ZEO300',
    ya_registrada: null,
    iva_calculado: '190000.00',
    iva_a_registrar: '190000.00',
    total_calculado: '1190000.00',
    crear: null,
  },
  bloqueos: [],
  avisos: [],
}

const CALCULO = {
  tipo: 'FACTURA',
  tipo_nombre: 'Factura electrónica',
  valor_iva: '190000.00',
  total: '1190000.00',
  dias_pago: 60,
  plazo_por_defecto: false,
  fecha_vencimiento: '2026-10-31',
  rte_fte_esperada: '40000.00',
  rte_ica_esperada: '9660.00',
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar(lectura: LecturaDian, repetido = false) {
  const onListo = vi.fn()
  const fetchFalso = vi.fn((url: string, opciones?: RequestInit) => {
    if (url.includes('/documentos-cobro/leer-dian/')) return responder(lectura)
    // B-2: la primera vez la API avisa que el número se repite; con la confirmación, registra.
    if (repetido && url.endsWith('/documentos-cobro/') && opciones?.method === 'POST' && !String(opciones.body).includes('confirmar_numero_repetido'))
      return responder({ detail: 'Ya hay una cuenta de cobro ZEO300 de otro cliente: confirme que el número es correcto.', codigo: 'numero_repetido' }, 400)
    if (url.includes('/documentos-cobro/calcular/')) return responder(CALCULO)
    if (url.includes('/documentos-cobro/') && opciones?.method === 'POST')
      return responder({ id: 1, numero: 'ZEO300', total: '1190000.00', fecha_vencimiento: '2026-10-31' }, 201)
    return responder({ count: 0, next: null, previous: null, results: [] })
  })
  vi.stubGlobal('fetch', fetchFalso)
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <EmpresaContext.Provider value={{ empresa: 'ZEO', setEmpresa: vi.fn() }}>
        <PanelDocumento onCerrar={vi.fn()} onListo={onListo} />
      </EmpresaContext.Provider>
    </QueryClientProvider>,
  )
  return { fetchFalso, onListo }
}

async function cargarZip() {
  const archivo = new File(['zip'], 'factura.zip', { type: 'application/zip' })
  await userEvent.upload(screen.getByLabelText('Archivo .zip o .xml de la factura de la DIAN'), archivo)
}

afterEach(() => vi.unstubAllGlobals())

test('el .zip de la DIAN llena el formulario y registra con el CUFE', async () => {
  const { fetchFalso, onListo } = montar(LECTURA)
  await cargarZip()

  expect(await screen.findByText('La DIAN validó esta factura.')).toBeInTheDocument()
  expect(screen.getByText(/ad0900\.xml · fv0900\.pdf/)).toBeInTheDocument()
  expect((screen.getByLabelText(/Número de la factura/) as HTMLInputElement).value).toBe('ZEO300')
  expect((screen.getByLabelText(/Días para pagar/) as HTMLInputElement).value).toBe('60')
  // Elige solo el trabajo al que le falta justo el valor de la factura.
  expect((screen.getByLabelText(/Trabajo de CLIENTE INVENTADO SAS/) as HTMLSelectElement).value).toBe('5')

  const registrar = screen.getByRole('button', { name: 'Registrar' })
  await waitFor(() => expect(registrar).toBeEnabled())
  await userEvent.click(registrar)
  await waitFor(() => expect(onListo).toHaveBeenCalled())

  const envio = fetchFalso.mock.calls.find(
    ([url, op]) => url.endsWith('/documentos-cobro/') && op?.method === 'POST',
  )
  const cuerpo = JSON.parse(String(envio?.[1]?.body))
  expect(cuerpo).toMatchObject({
    proyecto: 5,
    numero: 'ZEO300',
    fecha_emision: '2026-09-01',
    subtotal: '1000000.00',
    dias_pago: 60,
    cufe: 'cufe-de-prueba',
    iva_dian: '190000.00',
    total_dian: '1190000.00',
  })
})

test('si la factura de la DIAN no cuadra, lo dice y no deja registrar', async () => {
  montar({ ...LECTURA, bloqueos: ['El IVA de la factura no coincide con el que calcula la plataforma.'] })
  await cargarZip()

  expect(await screen.findByText(/El IVA de la factura no coincide/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Registrar' })).toBeDisabled()
})

test('número repetido: pregunta y, si la persona confirma, registra con la confirmación', async () => {
  const { fetchFalso, onListo } = montar(LECTURA, true)
  await cargarZip()
  const registrar = await screen.findByRole('button', { name: 'Registrar' })
  await waitFor(() => expect(registrar).toBeEnabled())
  await userEvent.click(registrar)
  const dialogo = await screen.findByRole('dialog', { name: /con un número repetido/ })
  expect(dialogo).toHaveTextContent(/de otro cliente/)
  expect(onListo).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'Sí, registrarla así' }))
  await waitFor(() => expect(onListo).toHaveBeenCalled())
  const envios = fetchFalso.mock.calls.filter(([url, op]) => url.endsWith('/documentos-cobro/') && op?.method === 'POST')
  expect(envios).toHaveLength(2)
  expect(JSON.parse(String(envios[1][1]?.body))).toMatchObject({ confirmar_numero_repetido: true })
})