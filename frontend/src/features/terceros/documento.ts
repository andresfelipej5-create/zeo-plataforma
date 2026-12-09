/** Partes comunes a clientes y proveedores. */

export type TipoDocumento = 'NIT' | 'CC' | 'CE' | 'PA'

export const TIPOS_DOCUMENTO: { valor: TipoDocumento; etiqueta: string }[] = [
  { valor: 'NIT', etiqueta: 'NIT' },
  { valor: 'CC', etiqueta: 'Cédula de ciudadanía' },
  { valor: 'CE', etiqueta: 'Cédula de extranjería' },
  { valor: 'PA', etiqueta: 'Pasaporte' },
]

/** "NIT 901900431-1", "CC 1020304" o "—". */
export function textoDocumento(t: {
  tipo_documento: string
  numero_documento: string
  digito_verificacion: string
}): string {
  if (!t.numero_documento) return '—'
  const dv = t.digito_verificacion ? `-${t.digito_verificacion}` : ''
  return `${t.tipo_documento} ${t.numero_documento}${dv}`.trim()
}

/** Filtro de estado de las listas de terceros. */
export type FiltroActivo = 'true' | 'false' | ''

export const OPCIONES_ACTIVO: { valor: FiltroActivo; etiqueta: string }[] = [
  { valor: 'true', etiqueta: 'Activos' },
  { valor: 'false', etiqueta: 'Inactivos' },
  { valor: '', etiqueta: 'Todos' },
]
