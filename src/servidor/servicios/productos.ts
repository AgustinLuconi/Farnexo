import type { Producto } from '../../compartido/esquemas.ts'
import { precioConAumento } from '../../compartido/reglas.ts'
import type { CambioPrecio, ProductoDetalle, ProductoResumen } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { enTransaccion, hoy, sqlDisponible, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { lotesDe } from './stock.ts'
import { posiciones } from './pedidos.ts'

/** $1 es la fecha de hoy y $2 la sucursal. */
const RESUMEN = `
  SELECT p.id, p.codigo_barras, p.nombre, p.droga, p.concentracion, p.forma, p.unidades, b.nombre AS laboratorio,
         p.condicion, p.cronico, p.precio, p.reserva, p.objetivo,
         (coalesce(e.total, 0) - coalesce(r.cantidad, 0))::int AS disponible, coalesce(r.cantidad, 0)::int AS reservado, e.proximo_vencimiento
  FROM producto p
  JOIN laboratorio b ON b.id = p.laboratorio_id
  LEFT JOIN (
    SELECT producto_id, sum(cantidad) AS total, min(vencimiento) FILTER (WHERE cantidad > 0) AS proximo_vencimiento
    FROM existencia WHERE sucursal_id = $2 AND NOT apartado AND vencimiento >= $1::date GROUP BY 1
  ) e ON e.producto_id = p.id
  LEFT JOIN reservado r ON r.producto_id = p.id AND r.sucursal_id = $2`

export function buscarProductos(ctx: Contexto, texto: string): Promise<ProductoResumen[]> {
  const palabras = texto.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((p) => `%${p.replace(/[\\%_]/g, '\\$&')}%`)
  return ctx.db.filas<ProductoResumen>(
    `${RESUMEN}
     WHERE lower(p.nombre || ' ' || p.droga || ' ' || p.concentracion || ' ' || b.nombre || ' ' || p.codigo_barras) LIKE ALL ($3::text[])
     ORDER BY p.nombre LIMIT 200`, [hoy(ctx), ctx.usuario.sucursalId, palabras])
}

/** Lo de venta libre que más sale en esta sucursal, para venderlo con un toque. */
export const frecuentes = (ctx: Contexto) => ctx.db.filas<ProductoResumen>(
  `SELECT q.* FROM (${RESUMEN} WHERE p.condicion = 'libre') q
   JOIN (SELECT i.producto_id, sum(i.cantidad) AS total FROM venta_item i JOIN venta v ON v.id = i.venta_id JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id
         WHERE k.sucursal_id = $2 AND v.estado = 'emitida' AND v.creado > $3::timestamptz - interval '30 days' GROUP BY 1) s ON s.producto_id = q.id
   WHERE q.disponible > 0 ORDER BY s.total DESC, q.nombre LIMIT 8`, [hoy(ctx), ctx.usuario.sucursalId, ctx.ahora])

export async function verProducto(ctx: Contexto, id: number): Promise<ProductoDetalle> {
  const { db, usuario: { sucursalId } } = ctx
  const base = encontrado(await una<ProductoResumen>(db, `${RESUMEN} WHERE p.id = $3`, [hoy(ctx), sucursalId, id]), 'el producto')
  const extra = (await una<{ laboratorioId: number; proveedorId: number; proveedor: string; costo: number }>(db,
    `SELECT p.laboratorio_id, p.proveedor_id, v.nombre AS proveedor, p.costo
     FROM producto p JOIN proveedor v ON v.id = p.proveedor_id WHERE p.id = $1`, [id]))!
  const [posicion] = await posiciones(ctx, [id])
  // Mismo criterio que la norma: igual droga, concentración y forma. Del más barato al más caro por unidad.
  const equivalentes = await db.filas<ProductoResumen>(
    `${RESUMEN}
     WHERE p.id <> $3 AND lower(p.droga) = lower($4) AND lower(p.concentracion) = lower($5) AND lower(p.forma) = lower($6)
     ORDER BY p.precio::numeric / p.unidades`, [hoy(ctx), sucursalId, id, base.droga, base.concentracion, base.forma])
  const movimientos = await db.filas<ProductoDetalle['movimientos'][number]>(
    `SELECT m.id, m.tipo, m.cantidad, l.numero AS lote, m.detalle, u.nombre AS usuario, m.creado
     FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id JOIN usuario u ON u.id = m.usuario_id
     WHERE l.producto_id = $1 AND m.sucursal_id = $2 ORDER BY m.id DESC LIMIT 30`, [id, sucursalId])
  const otrasSucursales = await db.filas<ProductoDetalle['otrasSucursales'][number]>(
    `SELECT s.id AS sucursal_id, s.nombre AS sucursal, ${sqlDisponible('$1', 's.id', '$3')} AS disponible
     FROM sucursal s WHERE s.id <> $2 ORDER BY s.nombre`, [id, sucursalId, hoy(ctx)])
  const precios = await db.filas<ProductoDetalle['precios'][number]>(
    'SELECT id, anterior, nuevo, motivo, creado FROM precio_historial WHERE producto_id = $1 ORDER BY id DESC LIMIT 20', [id])
  return {
    ...base, ...extra, enCamino: posicion!.enCamino, puntoPedido: posicion!.puntoPedido,
    lotes: await lotesDe(db, id, sucursalId), equivalentes, otrasSucursales, movimientos, precios,
  }
}

const valores = (p: Producto) => [p.codigoBarras, p.nombre, p.droga, p.concentracion, p.forma, p.unidades, p.laboratorioId,
  p.proveedorId, p.condicion, p.cronico, p.precio, p.costo, p.reserva, p.objetivo]

async function codigoLibre(db: Consulta, codigo: string, id = 0) {
  if (await una(db, 'SELECT 1 FROM producto WHERE codigo_barras = $1 AND id <> $2', [codigo, id])) {
    throw new ErrorNegocio('Ya hay un producto con ese código de barras.')
  }
}

export async function crearProducto(ctx: Contexto, p: Producto): Promise<{ id: number }> {
  await codigoLibre(ctx.db, p.codigoBarras)
  return (await una<{ id: number }>(ctx.db,
    `INSERT INTO producto (codigo_barras, nombre, droga, concentracion, forma, unidades, laboratorio_id, proveedor_id,
                           condicion, cronico, precio, costo, reserva, objetivo)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`, valores(p)))!
}

export async function guardarProducto(ctx: Contexto, id: number, p: Producto) {
  await codigoLibre(ctx.db, p.codigoBarras, id)
  await enTransaccion(ctx, async (tx) => {
    const antes = encontrado(await una<{ precio: number }>(tx.db, 'SELECT precio FROM producto WHERE id = $1 FOR NO KEY UPDATE', [id]), 'el producto')
    await tx.db.filas(
      `UPDATE producto SET codigo_barras = $1, nombre = $2, droga = $3, concentracion = $4, forma = $5, unidades = $6,
         laboratorio_id = $7, proveedor_id = $8, condicion = $9, cronico = $10, precio = $11, costo = $12, reserva = $13, objetivo = $14
       WHERE id = $15`, [...valores(p), id])
    if (antes.precio !== p.precio) await anotarPrecio(tx, id, antes.precio, p.precio, 'Cambio a mano')
  })
}

async function anotarPrecio(ctx: { db: Consulta; usuario: { id: number }; ahora: Date }, productoId: number, anterior: number, nuevo: number, motivo: string) {
  await ctx.db.filas('INSERT INTO precio_historial (producto_id, anterior, nuevo, motivo, usuario_id, creado) VALUES ($1, $2, $3, $4, $5, $6)',
    [productoId, anterior, nuevo, motivo, ctx.usuario.id, ctx.ahora])
}

interface Aumento { laboratorioId: number; porcentaje: number; redondeo: number }

async function calcularAumento(db: Consulta, a: Aumento, bloquear = false): Promise<CambioPrecio[]> {
  const filas = await db.filas<{ id: number; nombre: string; precio: number }>(
    `SELECT id, nombre, precio FROM producto WHERE laboratorio_id = $1 ORDER BY id ${bloquear ? 'FOR NO KEY UPDATE' : ''}`, [a.laboratorioId])
  return filas
    .map((p) => ({ productoId: p.id, nombre: p.nombre, anterior: p.precio, nuevo: precioConAumento(p.precio, a.porcentaje, a.redondeo) }))
    .filter((c) => c.anterior !== c.nuevo)
}

export const simularAumento = (ctx: Contexto, a: Aumento) => calcularAumento(ctx.db, a)

export function aplicarAumento(ctx: Contexto, a: Aumento) {
  return enTransaccion(ctx, async (tx) => {
    const cambios = await calcularAumento(tx.db, a, true)
    const signo = a.porcentaje > 0 ? '+' : ''
    for (const c of cambios) {
      await tx.db.filas('UPDATE producto SET precio = $2 WHERE id = $1', [c.productoId, c.nuevo])
      await anotarPrecio(tx, c.productoId, c.anterior, c.nuevo, `Lista del laboratorio (${signo}${a.porcentaje}%)`)
    }
    return { cambios: cambios.length }
  })
}
