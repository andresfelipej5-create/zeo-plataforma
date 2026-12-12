/**
 * Conversión entre lo que la persona escribe ("1.234.567,5") y lo que viaja a la API ("1234567.50").
 * Todo se hace con texto: nunca con float, para no perder precisión (CLAUDE.md §4.2).
 */

/** Deja solo dígitos y una coma decimal (máx. 2 decimales) y agrupa miles con punto. */
export function limpiarEntradaDinero(texto: string): string {
  const soloValidos = texto.replace(/[^\d,]/g, '')
  const [enteroCrudo, ...resto] = soloValidos.split(',')
  const tieneComa = resto.length > 0
  const decimales = resto.join('').slice(0, 2)
  const entero = enteroCrudo.replace(/^0+(?=\d)/, '')
  if (!entero && !tieneComa) return ''
  const agrupado = (entero || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return tieneComa ? `${agrupado},${decimales}` : agrupado
}

/** "1.234.567,5" → "1234567.50". Vacío → "". */
export function entradaADecimal(texto: string): string {
  const limpio = limpiarEntradaDinero(texto)
  if (!limpio) return ''
  const [entero, decimales = ''] = limpio.replace(/\./g, '').split(',')
  return `${entero}.${decimales.padEnd(2, '0')}`
}

/**
 * Cantidades y días (no dinero): deja dígitos y un separador decimal (coma o punto), máx. 2 decimales.
 * Devuelve el texto con punto decimal, listo para la API: "1,5" → "1.5".
 */
export function limpiarNumero(texto: string): string {
  const [entero, ...resto] = texto.replace(/,/g, '.').replace(/[^\d.]/g, '').split('.')
  return resto.length ? `${entero}.${resto.join('').slice(0, 2)}` : entero
}

/**
 * Suma textos decimales de la API ("700000.00" + "300000.5" → "1000000.50") en centavos enteros, sin float.
 * Solo para vista previa: el valor que vale es el que devuelve el servidor. Vacíos o inválidos cuentan como 0.
 */
export function sumarDecimales(valores: (string | null | undefined)[]): string {
  let centavos = 0n
  for (const valor of valores) {
    const coincide = /^(\d+)(?:\.(\d{0,2})\d*)?$/.exec((valor ?? '').trim())
    if (coincide) centavos += BigInt(coincide[1]) * 100n + BigInt((coincide[2] ?? '').padEnd(2, '0') || '0')
  }
  const texto = centavos.toString().padStart(3, '0')
  return `${texto.slice(0, -2)}.${texto.slice(-2)}`
}

/**
 * Signo de un texto decimal de la API: 1 positivo, 0 cero (o vacío), -1 negativo. Usarlo para saber si una diferencia
 * (neto, ganancia) es a favor o en contra: Centavos ignora el signo menos y daría 0 para un negativo.
 */
export function signoDecimal(valor: string | null | undefined): -1 | 0 | 1 {
  const texto = (valor ?? '').trim()
  const centavos = aCentavos(texto.replace(/^-/, ''))
  if (centavos === 0n) return 0
  return texto.startsWith('-') ? -1 : 1
}

/** "1234.5" → 123450n centavos. Vacío, inválido **o negativo** → 0n (ver signoDecimal). */
export function aCentavos(valor: string | null | undefined): bigint {
  const coincide = /^(\d+)(?:\.(\d{0,2})\d*)?$/.exec((valor ?? '').trim())
  if (!coincide) return 0n
  return BigInt(coincide[1]) * 100n + BigInt((coincide[2] ?? '').padEnd(2, '0') || '0')
}

/** a − b como texto decimal ("-50.00" si queda negativo). Solo vista previa: el servidor valida. */
export function restarDecimales(a: string, b: string): string {
  const diferencia = aCentavos(a) - aCentavos(b)
  const signo = diferencia < 0n ? '-' : ''
  const texto = (diferencia < 0n ? -diferencia : diferencia).toString().padStart(3, '0')
  return `${signo}${texto.slice(0, -2)}.${texto.slice(-2)}`
}

/** "1234567.00" → "1.234.567"; "42938.70" → "42.938,70". Vacío o inválido → "". */
export function decimalAEntrada(decimal: string | null | undefined): string {
  if (!decimal) return ''
  const coincide = /^(\d+)(?:\.(\d{1,2})\d*)?$/.exec(decimal.trim())
  if (!coincide) return ''
  const [, entero, decimales = ''] = coincide
  const agrupado = entero.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const sinCeros = decimales.replace(/0+$/, '')
  return sinCeros ? `${agrupado},${decimales.padEnd(2, '0')}` : agrupado
}
