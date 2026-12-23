/**
 * Cuentas que tienen que cerrar siempre, pase lo que pase en el mostrador.
 * Cada control es una consulta que devuelve lo que está mal: si no devuelve nada, cierra.
 */
import type { Db } from '../src/servidor/db.ts'

const CONTROLES: Record<string, string> = {
  'ningún lote queda en negativo': 'SELECT lote_id, sucursal_id, cantidad FROM existencia WHERE cantidad < 0',
  'lo reservado para encargos está en el estante': `
    SELECT r.* FROM reservado r WHERE r.cantidad > coalesce((SELECT sum(e.cantidad) FROM existencia e WHERE e.producto_id = r.producto_id AND e.sucursal_id = r.sucursal_id
      AND NOT e.apartado), 0)`,
  'cada venta bajó del stock lo que dice el comprobante, y cada anulación lo devolvió': `
    SELECT i.venta_id, i.producto_id FROM venta_item i JOIN venta v ON v.id = i.venta_id
    WHERE (CASE v.estado WHEN 'emitida' THEN i.cantidad ELSE 0 END) <> -coalesce((SELECT sum(m.cantidad) FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id
      WHERE m.venta_id = i.venta_id AND l.producto_id = i.producto_id), 0)`,
  'el stock sale de la sucursal donde se cobró': `
    SELECT v.id FROM venta v JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id JOIN movimiento_stock m ON m.venta_id = v.id WHERE m.sucursal_id <> k.sucursal_id`,
  'no se vendió nada vencido': `
    SELECT m.id FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id WHERE m.tipo = 'venta' AND l.vencimiento < (m.creado AT TIME ZONE 'America/Argentina/Buenos_Aires')::date`,
  'los renglones suman el total de la venta': `
    SELECT v.id FROM venta v JOIN venta_item i ON i.venta_id = v.id GROUP BY v.id
    HAVING v.total <> sum(i.precio * i.cantidad - i.descuento) OR v.cobertura <> sum(i.cobertura) OR v.descuento <> sum(i.descuento)`,
  'los pagos suman lo que tenía que pagar el cliente': `
    SELECT v.id FROM venta v WHERE v.a_cargo <> coalesce((SELECT sum(importe) FROM venta_pago WHERE venta_id = v.id), 0)`,
  'lo cobrado entró a la caja, y lo anulado salió': `
    SELECT v.id FROM venta v WHERE (CASE v.estado WHEN 'emitida' THEN coalesce((SELECT sum(importe) FROM venta_pago WHERE venta_id = v.id AND medio NOT IN ('cuenta', 'puntos')), 0) ELSE 0 END)
      <> coalesce((SELECT sum(importe) FROM movimiento_caja WHERE venta_id = v.id), 0)`,
  'cada cierre de caja esperaba el efectivo correcto': `
    SELECT t.id FROM turno t WHERE t.cerrado IS NOT NULL AND t.esperado <> t.fondo + coalesce((SELECT sum(importe) FROM movimiento_caja WHERE turno_id = t.id AND medio = 'efectivo'), 0)`,
  'ninguna caja tiene efectivo negativo': `
    SELECT t.id FROM turno t WHERE t.fondo + coalesce((SELECT sum(importe) FROM movimiento_caja WHERE turno_id = t.id AND medio = 'efectivo'), 0) < 0`,
  'los comprobantes van en orden y sin huecos': 'SELECT count(*), max(numero) FROM venta HAVING count(*) <> max(numero)',
  'los libros van en orden y sin huecos': 'SELECT sucursal_id, libro FROM asiento_libro GROUP BY 1, 2 HAVING count(*) <> max(numero) OR min(numero) <> 1',
  'el libro de control coincide con el estante': `
    SELECT DISTINCT ON (a.sucursal_id, a.producto_id) 1 FROM asiento_libro a WHERE a.libro = 'control'
      AND a.numero = (SELECT max(numero) FROM asiento_libro b WHERE b.libro = 'control' AND b.sucursal_id = a.sucursal_id AND b.producto_id = a.producto_id)
      AND a.saldo <> (SELECT sum(cantidad) FROM existencia e WHERE e.producto_id = a.producto_id AND e.sucursal_id = a.sucursal_id)`,
  'cada saldo del libro de control sigue al anterior': `
    SELECT * FROM (SELECT id, saldo - entra + sale AS antes, lag(saldo) OVER (PARTITION BY sucursal_id, producto_id ORDER BY numero) AS previo FROM asiento_libro WHERE libro = 'control') x
    WHERE previo IS NOT NULL AND antes <> previo`,
  'ningún cliente debe más que su límite': `
    SELECT c.id FROM cliente c JOIN movimiento_cliente m ON m.cliente_id = c.id GROUP BY c.id HAVING sum(m.importe) > c.limite_credito`,
  'nadie tiene puntos en negativo': 'SELECT cliente_id, sum(puntos) FROM movimiento_puntos GROUP BY 1 HAVING sum(puntos) < 0',
  'cada presentación suma sus recetas y sus débitos': `
    SELECT s.id FROM presentacion s JOIN presentacion_receta r ON r.presentacion_id = s.id GROUP BY s.id
    HAVING s.total <> sum(r.importe) OR s.debitado <> coalesce(sum(r.importe) FILTER (WHERE r.motivo_debito IS NOT NULL), 0)`,
  'ninguna receta se usó dos veces': `SELECT cuir FROM receta WHERE estado <> 'anulada' GROUP BY 1 HAVING count(*) > 1`,
  'entre sucursales no se pierde ni aparece nada': `
    SELECT l.producto_id FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id WHERE m.tipo = 'transferencia' GROUP BY 1
    HAVING -sum(m.cantidad) <> coalesce((SELECT sum(x.cantidad) FROM transferencia_lote x JOIN transferencia t ON t.id = x.transferencia_id JOIN lote y ON y.id = x.lote_id
      WHERE t.estado = 'enviada' AND y.producto_id = l.producto_id), 0)`,
  'lo recibido de cada pedido entró al stock': `
    SELECT 1 FROM (SELECT coalesce(sum(recibido), 0) AS n FROM pedido_item) p, (SELECT coalesce(sum(cantidad), 0) AS n FROM movimiento_stock WHERE tipo = 'compra') m WHERE p.n <> m.n`,
  'cada encargo entregado llevó lo que se pidió': `
    SELECT e.id FROM encargo e JOIN encargo_item i ON i.encargo_id = e.id WHERE e.estado = 'entregado'
      AND NOT EXISTS (SELECT 1 FROM venta_item v WHERE v.venta_id = e.venta_id AND v.producto_id = i.producto_id AND v.cantidad >= i.cantidad)`,
  'dos citas no se pisan': `
    SELECT a.id FROM cita a JOIN cita b ON b.id > a.id AND b.sucursal_id = a.sucursal_id AND a.inicio < b.fin AND b.inicio < a.fin
    WHERE a.estado IN ('reservada', 'atendida') AND b.estado IN ('reservada', 'atendida')`,
}
export const CANTIDAD_DE_CONTROLES = Object.keys(CONTROLES).length

export async function controlar(db: Db, hoy: string): Promise<string[]> {
  const mal: string[] = []
  for (const [nombre, sql] of Object.entries(CONTROLES)) {
    const filas = await db.filas(sql, sql.includes('$1') ? [hoy] : [])
    if (filas.length) mal.push(`${nombre}: ${filas.length} caso${filas.length === 1 ? '' : 's'}, por ejemplo ${JSON.stringify(filas[0])}`)
  }
  return mal
}
