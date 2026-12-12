import type { Tono } from '../../components/Insignia'
import type { EstadoCompra, EstadoObligacion, EstadoVerificacion, Impuesto } from './types'

/** Estados de una obligación, en palabras y con su tono (el color nunca va solo: siempre con la etiqueta). */
export const ESTADO_OBLIGACION: Record<EstadoObligacion, { etiqueta: string; tono: Tono }> = {
  PAGADA: { etiqueta: 'Pagada', tono: 'exito' },
  DECLARADA: { etiqueta: 'Declarada, falta pagar', tono: 'alerta' },
  POR_VERIFICAR: { etiqueta: 'Por verificar', tono: 'neutro' },
  VENCIDA: { etiqueta: 'Vencida', tono: 'peligro' },
  PROXIMA: { etiqueta: 'Vence pronto', tono: 'alerta' },
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'neutro' },
  SIN_FECHA: { etiqueta: 'Sin fecha oficial', tono: 'neutro' },
}

export const ESTADO_COMPRA: Record<EstadoCompra, { etiqueta: string; tono: Tono; ayuda: string }> = {
  POTENCIAL: {
    etiqueta: 'Podría descontarse',
    tono: 'neutro',
    ayuda: 'Es factura electrónica con IVA, pero el contador aún no confirma que se pueda descontar.',
  },
  PENDIENTE: {
    etiqueta: 'Falta soporte',
    tono: 'alerta',
    ayuda: 'No tiene factura electrónica registrada: sin ese soporte el IVA no se puede descontar.',
  },
  VALIDADO: { etiqueta: 'Validado', tono: 'exito', ayuda: 'El contador confirmó que este IVA se descuenta.' },
  NO_DESCONTABLE: {
    etiqueta: 'No descontable',
    tono: 'neutro',
    ayuda: 'Este IVA es un costo: no baja el IVA por pagar.',
  },
  RECHAZADO: { etiqueta: 'Rechazado', tono: 'peligro', ayuda: 'El contador lo revisó y no procede.' },
}

export const ESTADO_VERIFICACION: Record<EstadoVerificacion, { etiqueta: string; tono: Tono }> = {
  PENDIENTE: { etiqueta: 'Sin verificar', tono: 'alerta' },
  CERTIFICADO: { etiqueta: 'Certificado recibido', tono: 'neutro' },
  VERIFICADA: { etiqueta: 'Verificada', tono: 'exito' },
  RECHAZADA: { etiqueta: 'No corresponde', tono: 'peligro' },
}

/** Explicaciones cortas para el ⓘ de cada cifra (UX_UI §7: la ayuda va en el ⓘ, no en párrafos fijos). */
export const GLOSARIO = {
  debo:
    'Suma de lo que falta pagar de tus obligaciones que ya empezaron (IVA, retenciones, renta…). Es un estimado ' +
    'con lo registrado en la plataforma; el valor real es el que declare tu contador.',
  reservado:
    'Dinero que apartaste para impuestos. «Con soporte» es lo que de verdad pasaste a otra cuenta; «anotado» es ' +
    'solo una marca: el dinero sigue en tu cuenta de siempre.',
  proximas: 'Las obligaciones que vencen primero, con la fecha oficial de la DIAN según el último dígito de tu NIT.',
  iva_generado:
    'El IVA que cobraste en tus facturas de venta del periodo. Se declara aunque el cliente todavía no te haya pagado.',
  iva_recaudado:
    'La parte del IVA que ya te entró con los pagos de tus clientes. Si te pagan por partes, el IVA se reparte en ' +
    'cada pago.',
  iva_por_cobrar: 'IVA de facturas que todavía no te pagan. Ojo: igual hay que declararlo y pagarlo.',
  iva_descontable:
    'El IVA que pagaste en tus compras y que tu contador puede restar del IVA que cobraste. Solo cuenta lo que esté ' +
    '«validado»; lo demás es potencial.',
  iva_estimado:
    'IVA generado menos IVA descontable validado menos retenciones de IVA que te hicieron. Es un estimado, no el ' +
    'valor de la declaración.',
  retenciones_recibidas:
    'Lo que tus clientes te descontaron al pagarte y le pagan a la DIAN a tu nombre. Es un anticipo de tus impuestos ' +
    '(no una deuda): pide el certificado para poder usarlo.',
  retenciones_practicadas:
    'Lo que tú les descontaste a tus proveedores al pagarles. Ese dinero no es tuyo: hay que declararlo y pagarlo a ' +
    'la DIAN cada mes.',
  retenciones_por_pagar: 'Retenciones que les hiciste a tus proveedores y que aún no has pagado a la DIAN.',
  ventas: 'Ventas antes de IVA de las facturas y cuentas de cobro emitidas (sin las anuladas).',
  reserva_anotada:
    '«Apartado» es solo una anotación: el dinero sigue en tu cuenta normal. «Transferencia» es dinero que de verdad ' +
    'pasaste a otra cuenta y lleva su referencia bancaria.',
  por_validar:
    'Este dato no se ha podido confirmar con una fuente oficial vigente, o depende de algo que tu contador debe ' +
    'confirmar. Úsalo como guía.',
  periodicidad:
    'El filtro de fechas solo cambia lo que ves. Los periodos para declarar (IVA bimestral o cuatrimestral, ' +
    'retención mensual…) los fija tu perfil tributario.',
} as const

export const DESCRIPCION_IMPUESTO: Record<Impuesto, string> = {
  IVA: 'Impuesto que cobras en tus ventas. Se declara bimestral o cuatrimestralmente.',
  RETEFUENTE: 'Lo que les retienes a tus proveedores al pagarles. Se declara cada mes.',
  RETEIVA: 'Parte del IVA que un cliente grande te retiene al pagarte (o que tú retienes si eres agente).',
  RENTA: 'Impuesto anual sobre las utilidades. Las fechas dependen del tipo de contribuyente.',
  AUTORRETENCION: 'Anticipo de renta que algunas sociedades se practican a sí mismas en cada venta.',
  ICA: 'Impuesto municipal de industria y comercio, sobre los ingresos en cada municipio.',
  RETEICA: 'Retención del ICA que practicas a tus proveedores (si el municipio te nombró agente).',
  INC: 'Impuesto nacional al consumo (restaurantes, bares y algunos servicios).',
  RST: 'Régimen simple de tributación: reemplaza renta e ICA para quienes lo eligen.',
}

/** «+12,5 %» o «−3 %»; sin base anterior no hay porcentaje. */
export function textoVariacion(v: string | null | undefined): string | null {
  if (v === null || v === undefined) return null
  const n = Number(v)
  if (Number.isNaN(n)) return null
  const signo = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${signo}${Math.abs(n).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`
}

/** Tarifa guardada como fracción («0.0400») → «4 %». */
export function textoTarifa(t: string | null | undefined): string {
  if (t === null || t === undefined || t === '') return '—'
  const n = Number(t) * 100
  return `${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })} %`
}

export function diasHasta(fecha: string, hoy: string): number {
  const a = new Date(`${fecha}T00:00:00`)
  const b = new Date(`${hoy}T00:00:00`)
  return Math.round((a.getTime() - b.getTime()) / 86_400_000)
}

export function textoDias(dias: number): string {
  if (dias < 0) return dias === -1 ? 'venció ayer' : `venció hace ${-dias} días`
  if (dias === 0) return 'vence hoy'
  if (dias === 1) return 'vence mañana'
  return `vence en ${dias} días`
}
