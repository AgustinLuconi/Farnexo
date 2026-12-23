import { cantidadSugerida, puntoDePedido } from '../../compartido/reglas.ts'
import { finDeMes } from '../../compartido/fechas.ts'
import type { PedidoDetalle, PedidoResumen, Sugerencia } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { enTransaccion, hoy, sqlDisponible, type Contexto, type EnTransaccion } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { leerConfiguracion } from './configuracion.ts'
import { bloquearProductos, moverStock, obtenerOCrearLote } from './stock.ts'

/** Situación de cada producto frente a la reposición. Sin `ids`, la de todos. */
export async function posiciones(ctx: Contexto, ids: number[] | null = null, sucursalId = ctx.usuario.sucursalId): Promise<Sugerencia[]> {
  const { diasPromedio } = await leerConfiguracion(ctx.db)
  const filas = await ctx.db.filas<Omit<Sugerencia, 'puntoPedido' | 'sugerido' | 'sobraEn'> & { reserva: number; diasEntrega: number; vendido: number }>(
    `SELECT p.id AS producto_id, p.nombre, p.proveedor_id, v.nombre AS proveedor, v.dias_entrega, p.reserva, p.objetivo, p.costo,
            (coalesce(e.total, 0) - coalesce(r.cantidad, 0))::int AS disponible,
            (coalesce(c.total, 0) + coalesce(t.total, 0))::int AS en_camino, coalesce(s.total, 0)::int AS vendido
     FROM producto p
     JOIN proveedor v ON v.id = p.proveedor_id
     LEFT JOIN (SELECT producto_id, sum(cantidad) AS total FROM existencia
                WHERE sucursal_id = $5 AND NOT apartado AND vencimiento >= $1::date GROUP BY 1) e ON e.producto_id = p.id
     LEFT JOIN reservado r ON r.producto_id = p.id AND r.sucursal_id = $5
     LEFT JOIN (SELECT i.producto_id, sum(greatest(i.cantidad - i.recibido, 0)) AS total FROM pedido_item i
                JOIN pedido o ON o.id = i.pedido_id WHERE o.estado = 'enviado' AND o.sucursal_id = $5 GROUP BY 1) c ON c.producto_id = p.id
     LEFT JOIN (SELECT i.producto_id, sum(i.cantidad) AS total FROM transferencia_item i JOIN transferencia o ON o.id = i.transferencia_id
                WHERE o.estado IN ('pedida', 'enviada') AND o.destino_id = $5 GROUP BY 1) t ON t.producto_id = p.id
     LEFT JOIN (SELECT i.producto_id, sum(i.cantidad) AS total FROM venta_item i JOIN venta t ON t.id = i.venta_id
                JOIN turno u ON u.id = t.turno_id JOIN caja k ON k.id = u.caja_id
                WHERE t.estado = 'emitida' AND k.sucursal_id = $5 AND t.creado > $2::timestamptz - make_interval(days => $3::int) GROUP BY 1) s ON s.producto_id = p.id
     WHERE $4::int[] IS NULL OR p.id = ANY($4::int[])
     ORDER BY v.nombre, p.nombre`, [hoy(ctx), ctx.ahora, diasPromedio, ids, sucursalId])
  return filas.map(({ reserva, diasEntrega, vendido, ...f }) => {
    const datos = { ...f, reserva, diasEntrega, vendidoEnPeriodo: vendido, diasPeriodo: diasPromedio }
    return { ...f, puntoPedido: puntoDePedido(datos), sugerido: cantidadSugerida(datos), sobraEn: null }
  })
}

/** Lo que hay que reponer. Si a otra sucursal le sobra, se propone traerlo de ahí antes de comprar. */
export async function sugerencias(ctx: Contexto): Promise<Sugerencia[]> {
  const faltan = (await posiciones(ctx)).filter((s) => s.sugerido > 0)
  if (faltan.length === 0) return []
  const otras = await ctx.db.filas<{ id: number; nombre: string }>('SELECT id, nombre FROM sucursal WHERE id <> $1 ORDER BY id', [ctx.usuario.sucursalId])
  const sobrantes = await Promise.all(otras.map(async (o) => ({
    ...o, productos: new Map((await posiciones(ctx, faltan.map((f) => f.productoId), o.id)).map((p) => [p.productoId, p.disponible - p.puntoPedido - 1])),
  })))
  return faltan.map((f) => {
    const mejor = sobrantes.map((o) => ({ sucursalId: o.id, sucursal: o.nombre, cantidad: Math.min(f.sugerido, o.productos.get(f.productoId) ?? 0) }))
      .sort((a, b) => b.cantidad - a.cantidad)[0]
    return { ...f, sobraEn: mejor && mejor.cantidad > 0 ? mejor : null }
  })
}

const RESUMEN = `
  SELECT o.id, o.proveedor_id, v.nombre AS proveedor, o.estado, o.creado, o.enviado,
         count(i.producto_id)::int AS productos, coalesce(sum(i.cantidad * p.costo), 0)::bigint AS total
  FROM pedido o JOIN proveedor v ON v.id = o.proveedor_id
  LEFT JOIN pedido_item i ON i.pedido_id = o.id LEFT JOIN producto p ON p.id = i.producto_id`

export const listarPedidos = (ctx: Contexto) =>
  ctx.db.filas<PedidoResumen>(`${RESUMEN} WHERE o.sucursal_id = $1 GROUP BY o.id, v.id ORDER BY o.estado = 'borrador' DESC, o.estado = 'enviado' DESC, o.id DESC LIMIT 100`, [ctx.usuario.sucursalId])

export async function verPedido(ctx: Contexto, id: number): Promise<PedidoDetalle> {
  const pedido = encontrado(await una<PedidoResumen>(ctx.db, `${RESUMEN} WHERE o.id = $1 AND o.sucursal_id = $2 GROUP BY o.id, v.id`, [id, ctx.usuario.sucursalId]), 'el pedido')
  const items = await ctx.db.filas<PedidoDetalle['items'][number]>(
    `SELECT i.producto_id, p.nombre, i.cantidad, i.recibido, p.costo,
            ${sqlDisponible('p.id', '$3', '$2')} AS disponible
     FROM pedido_item i JOIN producto p ON p.id = i.producto_id WHERE i.pedido_id = $1 ORDER BY p.nombre`, [id, hoy(ctx), ctx.usuario.sucursalId])
  return { ...pedido, items }
}

async function borradorDe({ db, usuario, ahora }: EnTransaccion, proveedorId: number): Promise<number> {
  await db.filas(`INSERT INTO pedido (proveedor_id, creado, sucursal_id) VALUES ($1, $2, $3) ON CONFLICT (proveedor_id, sucursal_id) WHERE estado = 'borrador' DO NOTHING`, [proveedorId, ahora, usuario.sucursalId])
  return (await una<{ id: number }>(db, `SELECT id FROM pedido WHERE proveedor_id = $1 AND sucursal_id = $2 AND estado = 'borrador' FOR NO KEY UPDATE`, [proveedorId, usuario.sucursalId]))!.id
}

/** Suma lo sugerido al borrador de la droguería. Si el producto ya estaba, queda la cantidad mayor. */
export async function armarPedidoSugerido(ctx: Contexto, proveedorId: number): Promise<{ id: number }> {
  const items = (await sugerencias(ctx)).filter((s) => s.proveedorId === proveedorId)
  if (items.length === 0) throw new ErrorNegocio('Esta droguería no tiene nada para reponer.')
  return enTransaccion(ctx, async (tx) => {
    const { db } = tx
    const id = await borradorDe(tx, proveedorId)
    for (const i of items) {
      await db.filas(
        `INSERT INTO pedido_item (pedido_id, producto_id, cantidad) VALUES ($1, $2, $3)
         ON CONFLICT (pedido_id, producto_id) DO UPDATE SET cantidad = greatest(pedido_item.cantidad, excluded.cantidad)`,
        [id, i.productoId, i.sugerido])
    }
    return { id }
  })
}

/** Anota en el mostrador algo que pidieron y no había. Va al borrador de su droguería. */
export async function anotarFaltante(ctx: Contexto, productoId: number, cantidad: number): Promise<{ pedidoId: number }> {
  const producto = encontrado(await una<{ proveedorId: number }>(ctx.db, 'SELECT proveedor_id FROM producto WHERE id = $1', [productoId]), 'el producto')
  return enTransaccion(ctx, async (tx) => {
    const { db } = tx
    const pedidoId = await borradorDe(tx, producto.proveedorId)
    await db.filas(
      `INSERT INTO pedido_item (pedido_id, producto_id, cantidad) VALUES ($1, $2, $3)
       ON CONFLICT (pedido_id, producto_id) DO UPDATE SET cantidad = pedido_item.cantidad + excluded.cantidad`, [pedidoId, productoId, cantidad])
    return { pedidoId }
  })
}

async function pedidoEn({ db, usuario }: EnTransaccion, id: number, estado: PedidoResumen['estado'], accion: string) {
  const pedido = encontrado(await una<{ id: number; proveedorId: number; estado: string }>(db,
    'SELECT id, proveedor_id, estado FROM pedido WHERE id = $1 AND sucursal_id = $2 FOR NO KEY UPDATE', [id, usuario.sucursalId]), 'el pedido')
  if (pedido.estado !== estado) throw new ErrorNegocio(`No se puede ${accion}: el pedido está ${pedido.estado}.`)
  return pedido
}

/** Cambia cantidades del borrador. Con cantidad cero, el producto se quita. */
export const cambiarItems = (ctx: Contexto, id: number, items: { productoId: number; cantidad: number }[]) =>
  enTransaccion(ctx, async (tx) => {
    const { db } = tx
    await pedidoEn(tx, id, 'borrador', 'cambiar')
    for (const i of items) {
      if (i.cantidad === 0) await db.filas('DELETE FROM pedido_item WHERE pedido_id = $1 AND producto_id = $2', [id, i.productoId])
      else await db.filas('UPDATE pedido_item SET cantidad = $3 WHERE pedido_id = $1 AND producto_id = $2', [id, i.productoId, i.cantidad])
    }
  })

export const enviarPedido = (ctx: Contexto, id: number) =>
  enTransaccion(ctx, async (tx) => {
    const { db, ahora } = tx
    await pedidoEn(tx, id, 'borrador', 'enviar')
    if (!(await una(db, 'SELECT 1 FROM pedido_item WHERE pedido_id = $1', [id]))) throw new ErrorNegocio('El pedido está vacío.')
    await db.filas(`UPDATE pedido SET estado = 'enviado', enviado = $2 WHERE id = $1`, [id, ahora])
  })

/** Da por terminado un pedido enviado aunque falten productos: lo que no llegó deja de contarse como en camino. */
export const cerrarPedido = (ctx: Contexto, id: number) =>
  enTransaccion(ctx, async (tx) => {
    const { db, ahora } = tx
    await pedidoEn(tx, id, 'enviado', 'cerrar')
    await db.filas(
      `UPDATE pedido SET cerrado = $2, estado = CASE WHEN EXISTS (SELECT 1 FROM pedido_item WHERE pedido_id = $1 AND recibido > 0)
         THEN 'recibido' ELSE 'cancelado' END WHERE id = $1`, [id, ahora])
  })

interface Recepcion { comprobante: string; items: { productoId: number; cantidad: number; costo: number; lote: string; vencimiento: string }[] }

export const recibirPedido = (ctx: Contexto, id: number, datos: Recepcion) =>
  enTransaccion(ctx, async (tx) => {
    const { db, ahora } = tx
    const pedido = await pedidoEn(tx, id, 'enviado', 'recibir')
    await bloquearProductos(db, datos.items.map((i) => i.productoId))
    let total = 0
    for (const i of datos.items) {
      const vencimiento = finDeMes(i.vencimiento)
      if (vencimiento < hoy(tx)) throw new ErrorNegocio(`El lote ${i.lote} llegó vencido. No lo recibas: reclamalo a la droguería.`, 422)
      const pedida = await una(db, 'UPDATE pedido_item SET recibido = recibido + $3 WHERE pedido_id = $1 AND producto_id = $2 RETURNING 1', [id, i.productoId, i.cantidad])
      if (!pedida) throw new ErrorNegocio('Llegó un producto que no estaba en el pedido. Anotalo como faltante en un pedido nuevo.', 422)
      const loteId = await obtenerOCrearLote(db, i.productoId, i.lote, vencimiento)
      await moverStock(tx, { loteId, cantidad: i.cantidad, tipo: 'compra', detalle: `Comprobante ${datos.comprobante}` })
      await db.filas('UPDATE producto SET costo = $2 WHERE id = $1', [i.productoId, i.costo])
      total += i.costo * i.cantidad
    }
    await db.filas(
      'INSERT INTO movimiento_proveedor (proveedor_id, importe, detalle, pedido_id, creado) VALUES ($1, $2, $3, $4, $5)',
      [pedido.proveedorId, total, `Compra, comprobante ${datos.comprobante}`, id, ahora])
    const falta = await una(db, 'SELECT 1 FROM pedido_item WHERE pedido_id = $1 AND recibido < cantidad', [id])
    if (!falta) await db.filas(`UPDATE pedido SET estado = 'recibido', cerrado = $2 WHERE id = $1`, [id, ahora])
    return { total, completo: !falta }
  })
