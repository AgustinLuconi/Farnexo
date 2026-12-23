import type { Consulta, Db } from './db.ts'
import type { Usuario } from '../compartido/tipos.ts'
import { fechaArgentina } from '../compartido/fechas.ts'

/** Quién hace la operación y cuándo. El reloj entra por acá, así las pruebas y los datos de ejemplo pueden fijarlo. */
export interface Contexto {
  db: Db
  usuario: Usuario
  ahora: Date
}
export interface EnTransaccion extends Omit<Contexto, 'db'> { db: Consulta }

/**
 * Unidades que se pueden vender de un producto en una sucursal. Recibe expresiones SQL, nunca datos de una persona.
 */
export const sqlDisponible = (producto: string, sucursal: string, fecha: string) => `(
  coalesce((SELECT sum(cantidad) FROM existencia WHERE producto_id = ${producto} AND sucursal_id = ${sucursal} AND NOT apartado AND vencimiento >= ${fecha}::date), 0)
  - coalesce((SELECT cantidad FROM reservado WHERE producto_id = ${producto} AND sucursal_id = ${sucursal}), 0))::int`

export const hoy = (ctx: { ahora: Date }) => fechaArgentina(ctx.ahora)

export function enTransaccion<T>(ctx: Contexto, hacer: (ctx: EnTransaccion) => Promise<T>): Promise<T> {
  return ctx.db.transaccion((tx) => hacer({ ...ctx, db: tx }))
}

export async function siguienteNumero(db: Consulta, nombre: string): Promise<number> {
  const [fila] = await db.filas<{ valor: number }>(
    `INSERT INTO contador (nombre, valor) VALUES ($1, 1)
     ON CONFLICT (nombre) DO UPDATE SET valor = contador.valor + 1 RETURNING valor`, [nombre])
  return fila!.valor
}
