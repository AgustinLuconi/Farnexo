import type { Condicion } from '../../compartido/reglas.ts'
import { diasEntre } from '../../compartido/fechas.ts'
import type { Lote, LotePorVencer } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { enTransaccion, hoy, siguienteNumero, sqlDisponible, type Contexto, type EnTransaccion } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { leerConfiguracion } from './configuracion.ts'

/**
 * Bloquea los productos hasta que termine la transacción. Siempre en orden de id,
 * para que dos ventas simultáneas esperen su turno en lugar de trabarse entre sí.
 */
export async function bloquearProductos(db: Consulta, ids: number[]) {
  await db.filas('SELECT id FROM producto WHERE id = ANY($1::int[]) ORDER BY id FOR NO KEY UPDATE', [ids])
}

export function lotesDe(db: Consulta, productoId: number, sucursalId: number): Promise<Lote[]> {
  return db.filas<Lote>(
    `SELECT lote_id AS id, numero, vencimiento, cantidad, apartado FROM existencia
     WHERE producto_id = $1 AND sucursal_id = $2 AND cantidad > 0 ORDER BY vencimiento, lote_id`, [productoId, sucursalId])
}

interface Movimiento {
  loteId: number
  cantidad: number
  tipo: 'compra' | 'venta' | 'anulacion' | 'ajuste' | 'devolucion' | 'transferencia'
  detalle: string
  ventaId?: number
  recetaId?: number
}

/** Única puerta de entrada y salida del stock. También escribe el libro cuando el producto lo exige. */
export async function moverStock(ctx: EnTransaccion, m: Movimiento) {
  const { db, usuario, ahora } = ctx
  await db.filas(
    `INSERT INTO movimiento_stock (lote_id, cantidad, tipo, detalle, venta_id, usuario_id, creado, sucursal_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [m.loteId, m.cantidad, m.tipo, m.detalle, m.ventaId ?? null, usuario.id, ahora, usuario.sucursalId])

  const producto = encontrado(await una<{ id: number; condicion: Condicion }>(db,
    'SELECT p.id, p.condicion FROM producto p JOIN lote l ON l.producto_id = p.id WHERE l.id = $1', [m.loteId]), 'el lote')
  // El libro recetario registra dispensas. El de control registra todo lo que entra y sale.
  const esDispensa = m.tipo === 'venta' || m.tipo === 'anulacion'
  const libro = producto.condicion === 'restringida' ? 'control' : producto.condicion === 'archivada' && esDispensa ? 'recetario' : null
  if (!libro) return
  const saldo = await una<{ total: number }>(db, 'SELECT sum(cantidad)::int AS total FROM existencia WHERE producto_id = $1 AND sucursal_id = $2', [producto.id, usuario.sucursalId])
  await db.filas(
    `INSERT INTO asiento_libro (libro, numero, producto_id, lote_id, entra, sale, saldo, detalle, receta_id, usuario_id, creado, sucursal_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [libro, await siguienteNumero(db, `libro_${usuario.sucursalId}_${libro}`), producto.id, m.loteId, Math.max(m.cantidad, 0), Math.max(-m.cantidad, 0),
      saldo!.total, m.detalle, m.recetaId ?? null, usuario.id, ahora, usuario.sucursalId])
}

export async function obtenerOCrearLote(db: Consulta, productoId: number, numero: string, vencimiento: string): Promise<number> {
  await db.filas('INSERT INTO lote (producto_id, numero, vencimiento) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [productoId, numero, vencimiento])
  return (await una<{ id: number }>(db,
    'SELECT id FROM lote WHERE producto_id = $1 AND numero = $2 AND vencimiento = $3', [productoId, numero, vencimiento]))!.id
}

export async function ajustarPorConteo(ctx: Contexto, datos: { motivo: string; lotes: { loteId: number; contado: number }[] }) {
  return enTransaccion(ctx, async (tx) => {
    const ids = datos.lotes.map((l) => l.loteId)
    const productos = await tx.db.filas<{ productoId: number }>('SELECT DISTINCT producto_id FROM lote WHERE id = ANY($1::int[])', [ids])
    await bloquearProductos(tx.db, productos.map((p) => p.productoId))
    let cambios = 0
    for (const { loteId, contado } of datos.lotes) {
      const lote = encontrado(await una<{ cantidad: number }>(tx.db, 'SELECT cantidad FROM existencia WHERE lote_id = $1 AND sucursal_id = $2', [loteId, tx.usuario.sucursalId]), 'el lote')
      const diferencia = contado - lote.cantidad
      if (diferencia === 0) continue
      await moverStock(tx, { loteId, cantidad: diferencia, tipo: 'ajuste', detalle: datos.motivo })
      cambios++
    }
    await cuidarReservas(tx, productos.map((p) => p.productoId))
    return { cambios }
  })
}

/** Lo que está en la bolsa de un encargo no se puede apartar ni dar por perdido sin resolver antes ese encargo. */
async function cuidarReservas(tx: EnTransaccion, productoIds: number[]) {
  const falta = await una<{ nombre: string; codigos: string }>(tx.db,
    `SELECT p.nombre, (SELECT string_agg(e.codigo, ', ') FROM encargo e JOIN encargo_item i ON i.encargo_id = e.id
                       WHERE i.producto_id = p.id AND e.sucursal_id = $2 AND e.estado IN ('preparando', 'listo')) AS codigos
     FROM producto p JOIN reservado r ON r.producto_id = p.id AND r.sucursal_id = $2 WHERE p.id = ANY($1::int[]) AND ${sqlDisponible('p.id', '$2', '$3')} < 0 LIMIT 1`,
    [productoIds, tx.usuario.sucursalId, hoy(tx)])
  if (falta) throw new ErrorNegocio(`No alcanza para lo reservado de ${falta.nombre} (encargos ${falta.codigos}). Cancelá o entregá esos encargos primero.`, 422)
}

export const apartarLote = (ctx: Contexto, loteId: number, apartado: boolean) => enTransaccion(ctx, async (tx) => {
  const { db, usuario } = tx
  const lote = encontrado(await una<{ productoId: number }>(db, 'SELECT producto_id FROM existencia WHERE lote_id = $1 AND sucursal_id = $2', [loteId, usuario.sucursalId]), 'el lote')
  await bloquearProductos(db, [lote.productoId])
  await db.filas(apartado ? 'INSERT INTO lote_apartado VALUES ($1, $2) ON CONFLICT DO NOTHING' : 'DELETE FROM lote_apartado WHERE lote_id = $1 AND sucursal_id = $2',
    [loteId, usuario.sucursalId])
  if (apartado) await cuidarReservas(tx, [lote.productoId])
})

export async function lotesPorVencer(ctx: Contexto): Promise<LotePorVencer[]> {
  const { diasAvisoVencimiento } = await leerConfiguracion(ctx.db)
  const filas = await ctx.db.filas<Omit<LotePorVencer, 'dias' | 'aceptaDevolucion'> & { diasDevolucion: number }>(
    `SELECT e.lote_id AS id, e.numero, e.vencimiento, e.cantidad, e.apartado, p.id AS producto_id, p.nombre AS producto,
            p.costo, v.id AS proveedor_id, v.nombre AS proveedor, v.dias_devolucion
     FROM existencia e JOIN producto p ON p.id = e.producto_id JOIN proveedor v ON v.id = p.proveedor_id
     WHERE e.cantidad > 0 AND e.sucursal_id = $3 AND (e.apartado OR e.vencimiento <= $1::date + $2::int)
     ORDER BY e.vencimiento, p.nombre`, [hoy(ctx), diasAvisoVencimiento, ctx.usuario.sucursalId])
  return filas.map(({ diasDevolucion, ...f }) => {
    const dias = diasEntre(hoy(ctx), f.vencimiento)
    return { ...f, dias, aceptaDevolucion: dias >= diasDevolucion }
  })
}

/** Saca los lotes del stock y descuenta su costo de lo que se le debe a la droguería. */
export async function devolverLotes(ctx: Contexto, datos: { proveedorId: number; lotes: number[] }) {
  return enTransaccion(ctx, async (tx) => {
    const { db } = tx
    const deLotes = `FROM existencia e JOIN producto p ON p.id = e.producto_id WHERE e.lote_id = ANY($1::int[]) AND p.proveedor_id = $2 AND e.sucursal_id = $3`
    const productos = await db.filas<{ id: number }>(`SELECT DISTINCT p.id ${deLotes}`, [datos.lotes, datos.proveedorId, tx.usuario.sucursalId])
    await bloquearProductos(db, productos.map((p) => p.id))
    const lotes = await db.filas<{ loteId: number; cantidad: number; costo: number; apartado: boolean }>(
      `SELECT e.lote_id, e.cantidad, e.apartado, p.costo ${deLotes} AND e.cantidad > 0`, [datos.lotes, datos.proveedorId, tx.usuario.sucursalId])
    if (lotes.length !== new Set(datos.lotes).size) throw new ErrorNegocio('Hay lotes sin existencia o de otro proveedor. Actualizá la lista.')
    if (lotes.some((l) => !l.apartado)) throw new ErrorNegocio('Primero apartá los lotes, así nadie los vende mientras se devuelven.')
    let credito = 0
    for (const l of lotes) {
      await moverStock(tx, { loteId: l.loteId, cantidad: -l.cantidad, tipo: 'devolucion', detalle: 'Devolución a la droguería' })
      credito += l.costo * l.cantidad
    }
    await db.filas(
      `INSERT INTO movimiento_proveedor (proveedor_id, importe, detalle, creado) VALUES ($1, $2, $3, $4)`,
      [datos.proveedorId, -credito, `Devolución de ${lotes.length} lote${lotes.length === 1 ? '' : 's'}`, tx.ahora])
    return { credito }
  })
}

