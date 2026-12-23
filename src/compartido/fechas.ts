/** Las fechas sin hora viajan como texto AAAA-MM-DD y siempre son de Argentina. */

const ZONA = 'America/Argentina/Buenos_Aires'
const isoLocal = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' })

export function fechaArgentina(momento: Date): string {
  return isoLocal.format(momento)
}

function aUtc(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  return Date.UTC(a!, m! - 1, d!)
}

export function sumarDias(fecha: string, dias: number): string {
  return new Date(aUtc(fecha) + dias * 86_400_000).toISOString().slice(0, 10)
}

/** Días que van de `desde` a `hasta`. Negativo si `hasta` ya pasó. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aUtc(hasta) - aUtc(desde)) / 86_400_000)
}

/** Un vencimiento "2027-05" vale hasta el último día de ese mes. */
export function finDeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  return new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10)
}

export function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}

export function mesCorto(fecha: string): string {
  const [a, m] = fecha.split('-')
  return `${m}/${a}`
}

export function fechaHora(iso: string): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: ZONA, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(iso))
}
