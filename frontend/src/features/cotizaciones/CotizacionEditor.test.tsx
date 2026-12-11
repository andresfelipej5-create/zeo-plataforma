import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../api/client'
import { AuthContext, type EstadoAuth } from '../auth/AuthContext'
import { CotizacionEditor } from './CotizacionEditor'
import { editorVacio } from './datosEditor'

const AUTH: EstadoAuth = {
  usuario: {
    id: 1,
    username: 'prueba',
    first_name: '',
    last_name: '',
    email: '',
    roles: ['Operación'],
    permisos: [],
    is_superuser: false,
  },
  cargando: false,
  iniciarSesion: async () => {},
  cerrarSesion: async () => {},
}

const VACIO = { count: 0, next: null, previous: null, results: [] }

/** Respuesta inventada del servidor para la vista previa (los cálculos reales se prueban en el backend). */
const PREVIA = {
  pct_iva: '0.19000',
  pct_rte_fte: '0.04000',
  pct_rte_ica: '0.00966',
  subtotal: '1000000.00',
  valor_rte_fte: '0.00',
  valor_rte_ica: '0.00',
  total_antes_iva: '1000000.00',
  valor_iva: '190000.00',
  total: '1190000.00',
  costo_estimado: '0.00',
  margen_esperado: '1000000.00',
  items_sin_costo: 0,
  totales_items: ['1000000.00'],
}

function responder(datos: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(datos), { status }))
}

function montar(onGuardar = vi.fn().mockResolvedValue(undefined)) {
  localStorage.clear()
  const fetchFalso = vi.fn((url: string, _opciones?: RequestInit) => {
    if (url.includes('/cotizaciones/vista-previa/')) return responder(PREVIA)
    if (url.includes('/cotizaciones/siguiente-numero/')) return responder({ numero: 'ZEO-2026-0007' })
    if (url.includes('/categorias/')) return responder([{ id: 7, nombre: 'Asistencia' }])
    return responder(VACIO)
  })
  vi.stubGlobal('fetch', fetchFalso)
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={cliente}>
      <AuthContext.Provider value={AUTH}>
        <CotizacionEditor inicial={editorVacio('ZEO')} onGuardar={onGuardar} textoBoton="Guardar cotización" />
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return { onGuardar, fetchFalso }
}

describe('CotizacionEditor', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('muestra el número que tendrá y que todo es en pesos colombianos', async () => {
    montar()
    expect(await screen.findByText('N.º ZEO-2026-0007')).toBeInTheDocument()
    expect(screen.getByText('pesos colombianos (COP)')).toBeInTheDocument()
  })

  it('arranca con un ítem y permite agregar, duplicar y quitar', async () => {
    montar()
    expect(screen.getAllByRole('listitem', { name: /Ítem/ })).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Agregar ítem' }))
    expect(screen.getAllByRole('listitem', { name: /Ítem/ })).toHaveLength(2)
    await userEvent.type(screen.getAllByLabelText('Descripción')[0], 'Fotógrafo')
    await userEvent.click(screen.getByRole('button', { name: 'Duplicar ítem 1' }))
    expect(screen.getAllByLabelText('Descripción').map((e) => (e as HTMLInputElement).value)).toEqual([
      'Fotógrafo',
      'Fotógrafo',
      '',
    ])
    await userEvent.click(screen.getByRole('button', { name: 'Quitar ítem 3' }))
    expect(screen.getAllByRole('listitem', { name: /Ítem/ })).toHaveLength(2)
  })

  it('al escribir en cantidad o días se reemplaza el 1 (no queda "12" ni "10")', async () => {
    montar()
    const dias = screen.getByLabelText('Días de trabajo')
    await userEvent.click(dias)
    await userEvent.keyboard('3')
    expect(dias).toHaveValue('3')
    const cantidad = screen.getByLabelText('Cantidad')
    await userEvent.click(cantidad)
    await userEvent.keyboard('2')
    expect(cantidad).toHaveValue('2')
  })

  it('la operación es cantidad × valor; los días solo informan (caso de Andrés)', async () => {
    const { fetchFalso } = montar()
    await userEvent.click(screen.getByLabelText('Cantidad'))
    await userEvent.keyboard('2')
    await userEvent.click(screen.getByLabelText('Días de trabajo'))
    await userEvent.keyboard('10')
    await userEvent.type(screen.getByLabelText('Valor por unidad'), '500000')
    const item = screen.getByRole('listitem', { name: 'Ítem 1' })
    expect(within(item).getByText(/^2 unidades × \$\s500\.000$/)).toBeInTheDocument()
    await userEvent.click(screen.getByLabelText('Días de viaje'))
    await userEvent.keyboard('1')
    expect(within(item).getByText(/\+ 1 día de viaje al 50 %/)).toBeInTheDocument()
    // Los días se envían (para mostrarlos al cliente), pero el total lo calcula el servidor sin ellos.
    await waitFor(() => {
      const llamada = fetchFalso.mock.calls.findLast(([url]) => url.includes('vista-previa'))!
      expect(JSON.parse(String(llamada[1]?.body)).items[0]).toMatchObject({
        cantidad: '2',
        dias: '10',
        valor_unitario: '500000.00',
      })
    })
  })

  it('muestra los totales que calcula el servidor', async () => {
    const { fetchFalso } = montar()
    await userEvent.type(screen.getByLabelText('Valor por unidad'), '1000000')
    const totales = screen.getByRole('heading', { name: 'Totales (COP)' }).parentElement!
    expect(await within(totales).findByText('IVA 19 %')).toBeInTheDocument()
    expect(within(totales).getByText(/1\.190\.000/)).toBeInTheDocument()
    // Lo que se escribe viaja al servidor como texto decimal (sin float), tras la pausa de escritura.
    await waitFor(() => {
      const llamada = fetchFalso.mock.calls.findLast(([url]) => url.includes('vista-previa'))!
      expect(JSON.parse(String(llamada[1]?.body)).items[0].valor_unitario).toBe('1000000.00')
    })
    // El total del ítem que muestra la tarjeta es el del servidor.
    const item = screen.getByRole('listitem', { name: 'Ítem 1' })
    expect(await within(item).findByText(/Total del ítem/)).toHaveTextContent(/^Total del ítem:\s*$/)
    expect(within(item).getByText('Total del ítem:').parentElement).toHaveTextContent(/=\s*\$\s1\.000\.000/)
  })

  it('propone la descripción con el concepto y guía lo que falta', async () => {
    montar()
    expect(screen.getByText('Elegir el cliente (paso 1).')).toBeInTheDocument()
    expect(screen.getByText('Ítem 1: poner el valor.')).toBeInTheDocument()
    await screen.findByRole('option', { name: 'Asistencia' })
    await userEvent.selectOptions(screen.getByLabelText('Concepto'), 'Asistencia')
    expect(screen.getByLabelText('Descripción')).toHaveValue('Asistencia')
    expect(screen.queryByText('Ítem 1: escribir la descripción.')).not.toBeInTheDocument()
  })

  it('pide proveedor y costo solo cuando el ítem lo presta un proveedor', async () => {
    montar()
    expect(screen.queryByLabelText('Lo que nos cobra (por unidad)')).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('¿Quién lo presta?'), 'PROVEEDOR')
    expect(screen.getByLabelText('Proveedor')).toBeInTheDocument()
    expect(screen.getByLabelText('Lo que nos cobra (por unidad)')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('¿Quién lo presta?'), 'PROPIO')
    expect(screen.getByText('Es de ZËO: no hay que pagarle a nadie.')).toBeInTheDocument()
  })

  it('envía los días con punto decimal y muestra el error del servidor en el ítem', async () => {
    const onGuardar = vi
      .fn()
      .mockRejectedValue(new ApiError(400, { items: { '0': { proveedor: ['Elija el proveedor.'] } } }))
    montar(onGuardar)
    await userEvent.click(screen.getByLabelText('Días de trabajo'))
    await userEvent.keyboard('1,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cotización' }))
    expect(onGuardar).toHaveBeenCalledWith(
      expect.objectContaining({ empresa: 'ZEO', items: [expect.objectContaining({ dias: '1.5' })] }),
    )
    expect(await screen.findByText('Elija el proveedor.')).toBeInTheDocument()
    expect(screen.getByText('Revise los campos marcados.')).toBeInTheDocument()
  })

  it('la guía de cada paso queda en su ⓘ, no a la vista', async () => {
    montar()
    expect(screen.queryByText(/Agregue una línea por cada cosa que se cobra/)).not.toBeInTheDocument()
    const paso3 = screen.getByRole('heading', { name: /¿Qué se cobra\?/ }).parentElement!
    await userEvent.click(within(paso3).getByRole('button', { name: 'Ayuda' }))
    expect(await screen.findByText(/Agregue una línea por cada cosa que se cobra/)).toBeInTheDocument()
  })
})
