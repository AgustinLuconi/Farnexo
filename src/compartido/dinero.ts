/** Todos los importes del sistema son centavos enteros. Así no se pierde plata por redondeo. */

const formato = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
})

export function pesos(centavos: number): string {
  return formato.format(centavos / 100)
}

/** Convierte lo que escribe una persona ("1.250,50", "1250.5", "1250") a centavos. Devuelve null si no se entiende. */
export function leerPesos(texto: string): number | null {
  let limpio = texto.replace(/[$\s]/g, '')
  if (limpio.includes(',')) {
    limpio = limpio.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
    limpio = limpio.replace(/\./g, '')
  }
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null
  return Math.round(Number(limpio) * 100)
}

export function porcentaje(centavos: number, pct: number): number {
  return Math.round((centavos * pct) / 100)
}

/** Para tableros y gráficos, donde los centavos solo distraen. */
export const pesosRedondos = (centavos: number) => pesos(Math.round(centavos / 100) * 100).replace(/,00$/, '')
