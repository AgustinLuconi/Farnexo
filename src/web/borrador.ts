/**
 * Las ventas en curso. Puede haber varias a la vez: si un cliente va a buscar algo, su venta queda en espera
 * y se atiende al siguiente. Se guardan en la pestaña para no perderlas si se cambia de pantalla o se recarga.
 */
import { useState } from 'react'
import type { Condicion, Medio } from '../compartido/reglas.ts'
import type { ClienteResumen } from '../compartido/tipos.ts'

export interface ClienteElegido { id: number; nombre: string; dni: string; club: boolean; puntos: number; planes: { id: number; nombre: string }[] }

export interface Borrador {
  clave: string
  items: { productoId: number; nombre: string; forma: string; condicion: Condicion; cantidad: number }[]
  cliente: ClienteElegido | null
  planId: number | null
  receta: { cuir: string; fecha: string; medico: string; matricula: string; retiraNombre: string; retiraDni: string; token: string }
  medio: Medio
  /** Parte que se paga con un segundo medio. Null si se paga todo junto. */
  segundo: { medio: Medio; importe: number | null } | null
  encargo: { id: number; codigo: string } | null
}
interface Guardado { activa: string; ventas: Borrador[] }

const LUGAR = 'farmacia.ventas.2'

export const ventaNueva = (): Borrador => ({
  clave: crypto.randomUUID(), items: [], cliente: null, planId: null,
  receta: { cuir: '', fecha: '', medico: '', matricula: '', retiraNombre: '', retiraDni: '', token: '' },
  medio: 'efectivo', segundo: null, encargo: null,
})

export const conCliente = (b: Borrador, c: ClienteResumen): Borrador => ({
  ...b,
  cliente: { id: c.id, nombre: c.nombre, dni: c.dni, club: c.club, puntos: c.puntos, planes: c.afiliaciones.map((a) => ({ id: a.planId, nombre: a.plan })) },
  planId: c.afiliaciones[0]?.planId ?? null,
  receta: { ...b.receta, retiraNombre: b.receta.retiraNombre || c.nombre, retiraDni: b.receta.retiraDni || c.dni },
})

function leer(): Guardado {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(LUGAR) ?? 'null') as Guardado | null
    if (guardado?.ventas.length) return guardado
  } catch { /* Sin almacenamiento o con datos viejos: se empieza de cero. */ }
  const nueva = ventaNueva()
  return { activa: nueva.clave, ventas: [nueva] }
}

const escribir = (g: Guardado) => { try { sessionStorage.setItem(LUGAR, JSON.stringify(g)) } catch { /* Sigue en memoria. */ } }

export function olvidarVentas() {
  try { sessionStorage.removeItem(LUGAR) } catch { /* No había nada guardado. */ }
}

/** Abre una venta ya cargada, por ejemplo la de un encargo. Las que estaban en curso quedan en espera. */
export function empezarVenta(b: Borrador) {
  const ventas = leer().ventas.filter((v) => v.items.length > 0 && (!b.encargo || v.encargo?.id !== b.encargo.id))
  escribir({ activa: b.clave, ventas: [...ventas, b] })
}

/** Suma un producto a la venta en curso desde otra pantalla. */
export function agregarALaVenta(p: { id: number; nombre: string; forma: string; condicion: Condicion }) {
  const g = leer()
  const sumar = (b: Borrador): Borrador => ({
    ...b,
    items: b.items.some((i) => i.productoId === p.id)
      ? b.items.map((i) => i.productoId === p.id ? { ...i, cantidad: i.cantidad + 1 } : i)
      : [...b.items, { productoId: p.id, nombre: p.nombre, forma: p.forma, condicion: p.condicion, cantidad: 1 }],
    // Si cambia la compra, el canje de puntos se vuelve a elegir.
    segundo: b.segundo?.medio === 'puntos' ? null : b.segundo,
  })
  const activa = g.ventas.some((v) => v.clave === g.activa) ? g.activa : g.ventas[0]!.clave
  escribir({ activa, ventas: g.ventas.map((v) => v.clave === activa ? sumar(v) : v) })
}

export function useVentas() {
  const [g, setG] = useState(leer)
  const guardar = (nuevo: Guardado) => { setG(nuevo); escribir(nuevo) }
  const actual = g.ventas.find((v) => v.clave === g.activa) ?? g.ventas[0]!
  return {
    actual,
    enEspera: g.ventas.filter((v) => v !== actual),
    reemplazar: (b: Borrador) => guardar({ ...g, ventas: g.ventas.map((v) => v === actual ? b : v) }),
    cambiar: (c: Partial<Borrador>) => guardar({ ...g, ventas: g.ventas.map((v) => v === actual ? { ...v, ...c } : v) }),
    elegir: (clave: string) => guardar({ activa: clave, ventas: g.ventas.filter((v) => v.items.length > 0 || v.clave === clave) }),
    nueva: () => { const b = ventaNueva(); guardar({ activa: b.clave, ventas: [...g.ventas.filter((v) => v.items.length > 0), b] }) },
    terminar: () => {
      const resto = g.ventas.filter((v) => v !== actual)
      const siguiente = resto.at(-1) ?? ventaNueva()
      guardar({ activa: siguiente.clave, ventas: resto.length ? resto : [siguiente] })
    },
  }
}
