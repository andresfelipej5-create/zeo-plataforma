import type { FiltroEmpresa } from '../empresa/EmpresaContext'
import type { DatosEditor } from './CotizacionEditor'
import type { DatosResumen } from './ResumenTotales'
import { ITEM_VACIO, type Cotizacion } from './types'

let contador = 0
/** Clave local única para cada fila del editor. */
export function nuevaClave() {
  contador += 1
  return `fila-${contador}`
}

/** Fecha de hoy en hora local, 'AAAA-MM-DD'. */
export function hoy(): string {
  const d = new Date()
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
}

/** Cantidades y días para leer: "1.50" → "1,5"; "2.00" → "2". No es dinero. */
export function textoNumero(valor: string): string {
  if (!valor) return '0'
  const [entero, decimales = ''] = valor.split('.')
  const sinCeros = decimales.replace(/0+$/, '')
  return sinCeros ? `${entero || '0'},${sinCeros}` : entero || '0'
}

/**
 * Lo que le falta a la cotización antes de guardarla, en palabras sencillas (guía para quien la llena).
 * El servidor valida de todas formas; esto solo orienta.
 */
export function faltantes(encabezado: DatosEditor['encabezado'], filas: DatosEditor['filas']): string[] {
  const lista: string[] = []
  if (!encabezado.cliente) lista.push('Elegir el cliente (paso 1).')
  if (!encabezado.fecha) lista.push('Poner la fecha (paso 1).')
  if (filas.length === 0) lista.push('Agregar al menos un ítem (paso 3).')
  filas.forEach((f, i) => {
    const n = i + 1
    if (!f.categoria) lista.push(`Ítem ${n}: elegir qué es (concepto).`)
    if (!f.descripcion.trim()) lista.push(`Ítem ${n}: escribir la descripción.`)
    if (!f.valor_unitario || Number(f.valor_unitario) === 0) lista.push(`Ítem ${n}: poner el valor.`)
    if (!Number(f.cantidad)) lista.push(`Ítem ${n}: la cantidad debe ser mayor que 0.`)
    if (f.fuente === 'PROVEEDOR' && !f.proveedor) lista.push(`Ítem ${n}: elegir el proveedor.`)
  })
  return lista
}

/** Cotización nueva: empresa del filtro global (ZËO si están las dos), fecha de hoy y un ítem vacío. */
export function editorVacio(empresa: FiltroEmpresa, cliente: number | null = null): DatosEditor {
  return {
    encabezado: {
      empresa: empresa === 'JB' ? 'JB' : 'ZEO',
      fecha: hoy(),
      cliente,
      contacto: null,
      referencia: '',
      trabajo: '',
      territorio: '',
      tiempo: '',
      medios: '',
      concepto_general: '',
      validez_dias: '30',
      plazo_pago_dias: '30',
      sumar_retenciones: false,
      condiciones: '',
      notas: '',
    },
    filas: [{ ...ITEM_VACIO, clave: nuevaClave() }],
  }
}

/** «10.00» → «10» y «1.50» → «1.5»: las cantidades y los días se muestran como los escribe una persona. */
export function sinCerosDecimales(valor: string): string {
  return /^-?\d+\.\d+$/.test(valor) ? valor.replace(/\.?0+$/, '') : valor
}

export function editorDesdeCotizacion(c: Cotizacion): DatosEditor {
  return {
    encabezado: {
      empresa: c.empresa,
      fecha: c.fecha,
      cliente: c.cliente,
      contacto: c.contacto,
      referencia: c.referencia,
      trabajo: c.trabajo,
      territorio: c.territorio,
      tiempo: c.tiempo,
      medios: c.medios,
      concepto_general: c.concepto_general,
      validez_dias: String(c.validez_dias),
      plazo_pago_dias: String(c.plazo_pago_dias),
      sumar_retenciones: c.sumar_retenciones,
      condiciones: c.condiciones,
      notas: c.notas,
    },
    filas: c.items.map((i) => ({
      ...i,
      cantidad: sinCerosDecimales(i.cantidad),
      dias: sinCerosDecimales(i.dias),
      dias_viaje: sinCerosDecimales(i.dias_viaje),
      clave: nuevaClave(),
    })),
    clienteNombre: c.cliente_nombre,
  }
}

export function resumenGuardado(c: Cotizacion): DatosResumen {
  return {
    pct_iva: c.pct_iva,
    pct_rte_fte: c.pct_rte_fte,
    pct_rte_ica: c.pct_rte_ica,
    subtotal: c.subtotal,
    valor_rte_fte: c.valor_rte_fte,
    valor_rte_ica: c.valor_rte_ica,
    total_antes_iva: c.total_antes_iva,
    valor_iva: c.valor_iva,
    total: c.total,
    ...c.resumen_costos,
  }
}
