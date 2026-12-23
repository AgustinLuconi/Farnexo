/**
 * Reglas del negocio, sin base de datos ni pantalla.
 * El servidor las usa para decidir y la web para avisar antes, así no pueden contradecirse.
 */
import { porcentaje } from './dinero.ts'
import { diasEntre } from './fechas.ts'

export type Condicion = 'libre' | 'receta' | 'archivada' | 'restringida'

export const NOMBRE_CONDICION: Record<Condicion, string> = {
  libre: 'Venta libre',
  receta: 'Bajo receta',
  archivada: 'Receta archivada',
  restringida: 'Venta restringida',
}

export const exigeReceta = (c: Condicion) => c !== 'libre'
export const vaAlLibro = (c: Condicion) => c === 'archivada' || c === 'restringida'

// ---------- Receta y cobertura ----------

export interface ReglasPlan {
  cobertura: number
  coberturaCronica: number
  diasValidez: number
  maxProductos: number
  maxEnvases: number
}

export interface RenglonVenta {
  condicion: Condicion
  cronico: boolean
  cantidad: number
  precio: number
}

export interface RenglonCalculado {
  /** Ya con la promoción descontada. */
  subtotal: number
  descuento: number
  promocion: string | null
  coberturaPct: number
  cobertura: number
  aCargo: number
}

export interface ReglaPromocion { id: number; nombre: string; tipo: 'porcentaje' | 'segunda_unidad'; valor: number }

export const descuentoDe = (p: ReglaPromocion, precio: number, cantidad: number) =>
  p.tipo === 'porcentaje' ? porcentaje(precio * cantidad, p.valor) : porcentaje(precio, p.valor) * Math.floor(cantidad / 2)

/**
 * La venta libre no lleva cobertura, y es la única que lleva promociones. No se acumulan: gana la que más descuenta.
 * El tratamiento crónico usa el porcentaje más alto del plan.
 */
export function calcularRenglon(r: RenglonVenta, plan: ReglasPlan | null, promociones: ReglaPromocion[] = []): RenglonCalculado & { promocionId: number | null } {
  let mejor: { p: ReglaPromocion; descuento: number } | null = null
  for (const p of exigeReceta(r.condicion) ? [] : promociones) {
    const descuento = descuentoDe(p, r.precio, r.cantidad)
    if (descuento > (mejor?.descuento ?? 0)) mejor = { p, descuento }
  }
  const descuento = mejor?.descuento ?? 0
  const subtotal = r.precio * r.cantidad - descuento
  const coberturaPct = !plan || !exigeReceta(r.condicion) ? 0 : r.cronico ? plan.coberturaCronica : plan.cobertura
  const cobertura = porcentaje(subtotal, coberturaPct)
  return { subtotal, descuento, promocion: mejor?.p.nombre ?? null, promocionId: mejor?.p.id ?? null, coberturaPct, cobertura, aCargo: subtotal - cobertura }
}

/** Sin plan no hay regla de la obra social, pero la receta igual vence a los 30 días. */
export const VALIDEZ_SIN_PLAN = 30

export function problemasDeReceta(
  renglones: Pick<RenglonVenta, 'condicion' | 'cantidad'>[],
  receta: { fecha: string } | null,
  plan: ReglasPlan | null,
  hoy: string,
): string[] {
  const recetados = renglones.filter((r) => exigeReceta(r.condicion))
  if (recetados.length === 0) {
    return plan ? ['La obra social no cubre productos de venta libre. Quitá el plan o agregá un producto con receta.'] : []
  }
  if (!receta) return ['Hay productos que se venden con receta. Cargá la receta para seguir.']

  const problemas: string[] = []
  const dias = diasEntre(receta.fecha, hoy)
  const validez = plan?.diasValidez ?? VALIDEZ_SIN_PLAN
  if (dias < 0) problemas.push('La receta tiene fecha futura. Se puede usar recién desde ese día.')
  if (dias > validez) problemas.push(`La receta venció: tiene ${dias} días y vale ${validez}.`)
  if (plan && recetados.length > plan.maxProductos) {
    problemas.push(`El plan acepta hasta ${plan.maxProductos} productos por receta y hay ${recetados.length}.`)
  }
  if (plan && recetados.some((r) => r.cantidad > plan.maxEnvases)) {
    problemas.push(`El plan acepta hasta ${plan.maxEnvases} envases por producto.`)
  }
  return problemas
}

// ---------- Stock ----------

export interface LoteDisponible {
  id: number
  vencimiento: string
  cantidad: number
  apartado: boolean
}

export const loteVendible = (l: LoteDisponible, hoy: string) => !l.apartado && l.cantidad > 0 && l.vencimiento >= hoy

/** Reparte una cantidad entre lotes: sale primero el que vence antes. Devuelve null si no alcanza. */
export function repartirEnLotes(lotes: LoteDisponible[], cantidad: number, hoy: string) {
  const reparto: { loteId: number; cantidad: number }[] = []
  let falta = cantidad
  const orden = lotes
    .filter((l) => loteVendible(l, hoy))
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento) || a.id - b.id)
  for (const lote of orden) {
    if (falta === 0) break
    const toma = Math.min(falta, lote.cantidad)
    reparto.push({ loteId: lote.id, cantidad: toma })
    falta -= toma
  }
  return falta === 0 ? reparto : null
}

export interface DatosReposicion {
  disponible: number
  enCamino: number
  vendidoEnPeriodo: number
  diasPeriodo: number
  diasEntrega: number
  reserva: number
  objetivo: number
}

/** Punto de pedido = venta diaria × días que tarda la droguería + reserva. */
export function puntoDePedido(d: Pick<DatosReposicion, 'vendidoEnPeriodo' | 'diasPeriodo' | 'diasEntrega' | 'reserva'>) {
  return Math.ceil((d.vendidoEnPeriodo * d.diasEntrega) / d.diasPeriodo) + d.reserva
}

/** Cuánto pedir para volver al objetivo, descontando lo que ya está en camino. Cero si todavía no hace falta. */
export function cantidadSugerida(d: DatosReposicion): number {
  const posicion = d.disponible + d.enCamino
  const punto = puntoDePedido(d)
  if (posicion > punto) return 0
  return Math.max(0, Math.max(d.objetivo, punto) - posicion)
}

// ---------- Tratamientos ----------

/** Días que duran las unidades compradas, sin contar lo que sobre de una toma incompleta. */
export const diasQueDura = (unidades: number, porDia: number) => Math.floor(unidades / porDia)

// ---------- Caja ----------

export const MEDIOS = ['efectivo', 'debito', 'credito', 'transferencia', 'cuenta', 'puntos'] as const
export type Medio = (typeof MEDIOS)[number]
export const NOMBRE_MEDIO: Record<Medio, string> = {
  efectivo: 'Efectivo',
  debito: 'Débito',
  credito: 'Crédito',
  transferencia: 'Transferencia o QR',
  cuenta: 'Cuenta corriente',
  puntos: 'Puntos del club',
}

export const BILLETES = [20000, 10000, 5000, 2000, 1000, 500, 200, 100] as const

export function sumarBilletes(conteo: Record<string, number>, monedas = 0): number {
  return BILLETES.reduce((total, b) => total + b * 100 * (conteo[b] ?? 0), monedas)
}

/** Precio nuevo con el aumento aplicado, redondeado hacia arriba al múltiplo pedido (en centavos). */
export function precioConAumento(precio: number, pct: number, redondeo: number): number {
  const nuevo = Math.round(precio * (1 + pct / 100))
  return Math.ceil(nuevo / redondeo) * redondeo
}
