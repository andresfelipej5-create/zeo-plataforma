/** Tope "redondo" del eje (paso de 1, 2, 2.5, 3, 4, 5, 6 u 8 × 10ⁿ) y las marcas: 0, ¼, ½, ¾ y el tope. */
export function escalaBonita(maximo: number, partes = 4): { tope: number; marcas: number[] } {
  if (!(maximo > 0)) return { tope: 0, marcas: [0] }
  const paso = maximo / partes
  const potencia = 10 ** Math.floor(Math.log10(paso))
  const base = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * potencia >= paso) ?? 10
  const pasoBonito = base * potencia
  const tope = pasoBonito * partes
  return { tope, marcas: Array.from({ length: partes + 1 }, (_, i) => i * pasoBonito) }
}

/** Porcentaje entero de `parte` sobre `total` (0 si el total es 0). */
export function porcentaje(parte: number, total: number): number {
  return total > 0 ? Math.round((parte / total) * 100) : 0
}
