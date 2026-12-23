import type { TransferenciaResumen } from '../../compartido/tipos.ts'
import { repartirEnLotes } from '../../compartido/reglas.ts'
import { una } from '../db.ts'
import { enTransaccion, hoy, sqlDisponible, type Contexto, type EnTransaccion } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { bloquearProductos, lotesDe, moverStock } from './stock.ts'

/** Las que entran o salen de esta sucursal. Primero las que esperan que alguien haga algo. */
export const listarTransferencias = (ctx: Contexto) => ctx.db.filas<TransferenciaResumen>(
  `SELECT t.id, t.origen_id, o.nombre AS origen, t.destino_id, d.nombre AS destino, t.estado, t.creado,
          (SELECT json_agg(json_build_object('productoId', p.id, 'nombre', p.nombre, 'cantidad', i.cantidad) ORDER BY p.nombre)
           FROM transferencia_item i JOIN producto p ON p.id = i.producto_id WHERE i.transferencia_id = t.id) AS items
   FROM transferencia t JOIN sucursal o ON o.id = t.origen_id JOIN sucursal d ON d.id = t.destino_id
   WHERE $1 IN (t.origen_id, t.destino_id) ORDER BY t.estado IN ('pedida', 'enviada') DESC, t.id DESC LIMIT 50`, [ctx.usuario.sucursalId])

/** La sucursal que necesita algo se lo pide a otra. */
export function pedirTransferencia(ctx: Contexto, d: { origenId: number; items: { productoId: number; cantidad: number }[] }): Promise<{ id: number }> {
  if (d.origenId === ctx.usuario.sucursalId) throw new ErrorNegocio('Elegí otra sucursal: esta ya es la tuya.', 422)
  return enTransaccion(ctx, async ({ db, usuario, ahora }) => {
    encontrado(await una(db, 'SELECT 1 FROM sucursal WHERE id = $1', [d.origenId]), 'la sucursal')
    const { id } = (await una<{ id: number }>(db, 'INSERT INTO transferencia (origen_id, destino_id, creado) VALUES ($1, $2, $3) RETURNING id', [d.origenId, usuario.sucursalId, ahora]))!
    for (const i of d.items) {
      await db.filas(`INSERT INTO transferencia_item VALUES ($1, $2, $3)
                      ON CONFLICT (transferencia_id, producto_id) DO UPDATE SET cantidad = transferencia_item.cantidad + excluded.cantidad`, [id, i.productoId, i.cantidad])
    }
    return { id }
  })
}

async function buscar({ db, usuario }: EnTransaccion, id: number, estado: TransferenciaResumen['estado'], quien: 'origen' | 'destino') {
  const t = encontrado(await una<{ origenId: number; destinoId: number; estado: string }>(db, 'SELECT origen_id, destino_id, estado FROM transferencia WHERE id = $1 FOR NO KEY UPDATE', [id]), 'la transferencia')
  if ((quien === 'origen' ? t.origenId : t.destinoId) !== usuario.sucursalId) throw new ErrorNegocio('Eso lo hace la otra sucursal.', 403, 'permiso')
  if (t.estado !== estado) throw new ErrorNegocio(`No se puede: la transferencia ya está ${t.estado}.`)
}

/** Sale de esta sucursal: baja los lotes que vencen antes y anota cuáles viajan. */
export const enviarTransferencia = (ctx: Contexto, id: number) => enTransaccion(ctx, async (tx) => {
  const { db, usuario, ahora } = tx
  await buscar(tx, id, 'pedida', 'origen')
  const items = await db.filas<{ productoId: number; nombre: string; cantidad: number }>(
    'SELECT i.producto_id, p.nombre, i.cantidad FROM transferencia_item i JOIN producto p ON p.id = i.producto_id WHERE i.transferencia_id = $1', [id])
  await bloquearProductos(db, items.map((i) => i.productoId))
  for (const i of items) {
    const { libre } = (await una<{ libre: number }>(db, `SELECT ${sqlDisponible('$1', '$2', '$3')} AS libre`, [i.productoId, usuario.sucursalId, hoy(tx)]))!
    const reparto = libre >= i.cantidad ? repartirEnLotes(await lotesDe(db, i.productoId, usuario.sucursalId), i.cantidad, hoy(tx)) : null
    if (!reparto) throw new ErrorNegocio(`No alcanza ${i.nombre}: piden ${i.cantidad} y hay ${libre} libres.`, 422)
    for (const l of reparto) {
      await moverStock(tx, { loteId: l.loteId, cantidad: -l.cantidad, tipo: 'transferencia', detalle: `Envío ${id} a otra sucursal` })
      await db.filas('INSERT INTO transferencia_lote VALUES ($1, $2, $3)', [id, l.loteId, l.cantidad])
    }
  }
  await db.filas(`UPDATE transferencia SET estado = 'enviada', enviado = $2 WHERE id = $1`, [id, ahora])
})

export const recibirTransferencia = (ctx: Contexto, id: number) => enTransaccion(ctx, async (tx) => {
  const { db, ahora } = tx
  await buscar(tx, id, 'enviada', 'destino')
  const lotes = await db.filas<{ loteId: number; productoId: number; cantidad: number }>(
    'SELECT t.lote_id, l.producto_id, t.cantidad FROM transferencia_lote t JOIN lote l ON l.id = t.lote_id WHERE t.transferencia_id = $1', [id])
  await bloquearProductos(db, lotes.map((l) => l.productoId))
  for (const l of lotes) await moverStock(tx, { loteId: l.loteId, cantidad: l.cantidad, tipo: 'transferencia', detalle: `Llegó el envío ${id}` })
  await db.filas(`UPDATE transferencia SET estado = 'recibida', recibido = $2 WHERE id = $1`, [id, ahora])
})

/** Solo antes de que salga la mercadería. La puede cancelar cualquiera de las dos sucursales. */
export const cancelarTransferencia = (ctx: Contexto, id: number) => enTransaccion(ctx, async ({ db, usuario }) => {
  if (!(await una(db, `UPDATE transferencia SET estado = 'cancelada' WHERE id = $1 AND estado = 'pedida' AND $2 IN (origen_id, destino_id) RETURNING id`, [id, usuario.sucursalId]))) {
    throw new ErrorNegocio('Ya no se puede cancelar: la mercadería salió o alguien la canceló antes.')
  }
})
