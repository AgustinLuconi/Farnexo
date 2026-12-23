import type { z } from 'zod'
import type { PagoProveedor, Proveedor } from '../../compartido/esquemas.ts'
import { pesos } from '../../compartido/dinero.ts'
import type { ProveedorDetalle, ProveedorResumen } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'

const RESUMEN = `
  SELECT v.*, coalesce((SELECT sum(importe) FROM movimiento_proveedor WHERE proveedor_id = v.id), 0)::bigint AS saldo FROM proveedor v`

export const listarProveedores = (ctx: Contexto) => ctx.db.filas<ProveedorResumen>(`${RESUMEN} ORDER BY v.nombre`)

export async function verProveedor(ctx: Contexto, id: number): Promise<ProveedorDetalle> {
  const proveedor = encontrado(await una<ProveedorResumen>(ctx.db, `${RESUMEN} WHERE v.id = $1`, [id]), 'el proveedor')
  const movimientos = await ctx.db.filas<ProveedorDetalle['movimientos'][number]>(
    'SELECT id, importe, detalle, creado FROM movimiento_proveedor WHERE proveedor_id = $1 ORDER BY id DESC LIMIT 50', [id])
  return { ...proveedor, movimientos }
}

export async function guardarProveedor(ctx: Contexto, id: number | null, p: z.infer<typeof Proveedor>): Promise<{ id: number }> {
  const cuit = p.cuit.replace(/-/g, '')
  if (await una(ctx.db, 'SELECT 1 FROM proveedor WHERE cuit = $1 AND id <> $2', [cuit, id ?? 0])) throw new ErrorNegocio('Ya hay un proveedor con ese CUIT.')
  const datos = [p.nombre, cuit, p.telefono, p.diasEntrega, p.diasDevolucion]
  return encontrado(id
    ? await una<{ id: number }>(ctx.db, 'UPDATE proveedor SET nombre = $1, cuit = $2, telefono = $3, dias_entrega = $4, dias_devolucion = $5 WHERE id = $6 RETURNING id', [...datos, id])
    : await una<{ id: number }>(ctx.db, 'INSERT INTO proveedor (nombre, cuit, telefono, dias_entrega, dias_devolucion) VALUES ($1, $2, $3, $4, $5) RETURNING id', datos), 'el proveedor')
}

export function pagarProveedor(ctx: Contexto, id: number, pago: z.infer<typeof PagoProveedor>) {
  return enTransaccion(ctx, async ({ db, ahora }) => {
    encontrado(await una(db, 'SELECT id FROM proveedor WHERE id = $1 FOR NO KEY UPDATE', [id]), 'el proveedor')
    const { saldo } = (await una<ProveedorResumen>(db, `${RESUMEN} WHERE v.id = $1`, [id]))!
    if (pago.importe > saldo) throw new ErrorNegocio(`Se le deben ${pesos(Math.max(saldo, 0))}. No se puede pagar más que eso.`, 422)
    await db.filas('INSERT INTO movimiento_proveedor (proveedor_id, importe, detalle, creado) VALUES ($1, $2, $3, $4)', [id, -pago.importe, `Pago: ${pago.detalle}`, ahora])
  })
}
