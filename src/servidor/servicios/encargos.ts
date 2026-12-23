import type { z } from 'zod'
import type { NuevoEncargo } from '../../compartido/esquemas.ts'
import type { Encargo } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { enTransaccion, hoy, sqlDisponible, type Contexto, type EnTransaccion } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { bloquearProductos } from './stock.ts'

const LETRAS = 'ACDEFHJKLMNPRTUVWXY'

/** Código corto para retirar: una letra y tres números. Sin letras que se confundan con números. */
function codigoNuevo(): string {
  const [a, b] = crypto.getRandomValues(new Uint32Array(2))
  return LETRAS[a! % LETRAS.length]! + String(b! % 1000).padStart(3, '0')
}

const ENCARGO = `
  SELECT e.id, e.codigo, e.cliente_id, e.nombre, e.telefono, e.canal, e.nota, e.estado, e.creado, e.prometido, e.listo, u.nombre AS controlo, e.venta_id,
         (SELECT json_agg(json_build_object('productoId', p.id, 'nombre', p.nombre, 'codigoBarras', p.codigo_barras, 'forma', p.forma, 'condicion', p.condicion,
            'cantidad', i.cantidad, 'controlado', i.controlado, 'disponible', ${sqlDisponible('p.id', 'e.sucursal_id', '$2')}) ORDER BY p.nombre)
          FROM encargo_item i JOIN producto p ON p.id = i.producto_id WHERE i.encargo_id = e.id) AS items
  FROM encargo e LEFT JOIN usuario u ON u.id = e.controlo_id WHERE e.sucursal_id = $1`

/** Los abiertos, y los que se terminaron en las últimas 24 horas. */
export const listarEncargos = (ctx: Contexto) => ctx.db.filas<Encargo>(
  `${ENCARGO} AND (e.estado IN ('nuevo', 'preparando', 'listo') OR e.creado > $3::timestamptz - interval '1 day') ORDER BY e.prometido`,
  [ctx.usuario.sucursalId, hoy(ctx), ctx.ahora])

export const verEncargo = async (ctx: Contexto, id: number) =>
  encontrado(await una<Encargo>(ctx.db, `${ENCARGO} AND e.id = $3`, [ctx.usuario.sucursalId, hoy(ctx), id]), 'el encargo')

export function crearEncargo(ctx: Contexto, d: z.infer<typeof NuevoEncargo>): Promise<{ id: number; codigo: string }> {
  return enTransaccion(ctx, async (tx) => {
    const { db, usuario, ahora } = tx
    let codigo = codigoNuevo()
    while (await una(db, 'SELECT 1 FROM encargo WHERE codigo = $1', [codigo])) codigo = codigoNuevo()
    const { id } = (await una<{ id: number }>(db,
      `INSERT INTO encargo (codigo, sucursal_id, cliente_id, nombre, telefono, canal, nota, creado, prometido) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [codigo, usuario.sucursalId, d.clienteId, d.nombre, d.telefono, d.canal, d.nota, ahora, new Date(ahora.getTime() + d.minutos * 60_000)]))!
    for (const i of d.items) {
      await db.filas(`INSERT INTO encargo_item (encargo_id, producto_id, cantidad) VALUES ($1, $2, $3)
                      ON CONFLICT (encargo_id, producto_id) DO UPDATE SET cantidad = encargo_item.cantidad + excluded.cantidad`, [id, i.productoId, i.cantidad])
    }
    return { id, codigo }
  })
}

async function enEstado({ db, usuario }: EnTransaccion, id: number, estados: Encargo['estado'][]) {
  const e = encontrado(await una<{ estado: Encargo['estado'] }>(db, 'SELECT estado FROM encargo WHERE id = $1 AND sucursal_id = $2 FOR NO KEY UPDATE', [id, usuario.sucursalId]), 'el encargo')
  if (!estados.includes(e.estado)) throw new ErrorNegocio('Otra persona ya movió este encargo. Actualizá la lista.')
}

/** Empieza a prepararlo y reserva las unidades, para que no se vendan en el mostrador. */
export const prepararEncargo = (ctx: Contexto, id: number) => enTransaccion(ctx, async (tx) => {
  const { db, usuario } = tx
  await enEstado(tx, id, ['nuevo'])
  const items = await db.filas<{ productoId: number; nombre: string; cantidad: number }>(
    'SELECT i.producto_id, p.nombre, i.cantidad FROM encargo_item i JOIN producto p ON p.id = i.producto_id WHERE i.encargo_id = $1', [id])
  await bloquearProductos(db, items.map((i) => i.productoId))
  for (const i of items) {
    const { libre } = (await una<{ libre: number }>(db, `SELECT ${sqlDisponible('$1', '$2', '$3')} AS libre`, [i.productoId, usuario.sucursalId, hoy(tx)]))!
    if (libre < i.cantidad) throw new ErrorNegocio(`No alcanza ${i.nombre}: hacen falta ${i.cantidad} y hay ${libre}. Pedilo a otra sucursal o anotá el faltante.`, 422)
  }
  await db.filas(`UPDATE encargo SET estado = 'preparando' WHERE id = $1`, [id])
})

/** Control antes de cerrar la bolsa: se escanea cada envase y tiene que ser uno de los pedidos. */
export const controlarEnvase = (ctx: Contexto, id: number, codigo: string) => enTransaccion(ctx, async (tx) => {
  const { db, usuario, ahora } = tx
  await enEstado(tx, id, ['preparando'])
  const item = await una<{ productoId: number; nombre: string; cantidad: number; controlado: number }>(db,
    `SELECT i.producto_id, p.nombre, i.cantidad, i.controlado FROM encargo_item i JOIN producto p ON p.id = i.producto_id WHERE i.encargo_id = $1 AND p.codigo_barras = $2`, [id, codigo])
  if (!item) throw new ErrorNegocio('Ese producto no es de este encargo. Sacalo de la bolsa y buscá el correcto.', 422, 'equivocado')
  if (item.controlado >= item.cantidad) throw new ErrorNegocio(`Ya controlaste todos los envases de ${item.nombre}.`, 422)
  await db.filas('UPDATE encargo_item SET controlado = controlado + 1 WHERE encargo_id = $1 AND producto_id = $2', [id, item.productoId])
  const falta = await una(db, 'SELECT 1 FROM encargo_item WHERE encargo_id = $1 AND controlado < cantidad', [id])
  if (!falta) await db.filas(`UPDATE encargo SET estado = 'listo', listo = $2, controlo_id = $3 WHERE id = $1`, [id, ahora, usuario.id])
  return { listo: !falta }
})

export const cancelarEncargo = (ctx: Contexto, id: number) => enTransaccion(ctx, async (tx) => {
  await enEstado(tx, id, ['nuevo', 'preparando', 'listo'])
  await tx.db.filas(`UPDATE encargo SET estado = 'cancelado' WHERE id = $1`, [id])
})
