import { sumarDias } from '../../compartido/fechas.ts'
import type { Busqueda, Reporte } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { hoy, sqlDisponible, type Contexto } from '../contexto.ts'

const LOCAL = `(v.creado AT TIME ZONE 'America/Argentina/Buenos_Aires')`
/** $1 desde, $2 hasta (sin incluir), $3 sucursal o null para toda la cadena. */
const VENTAS = `venta v JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id JOIN sucursal s ON s.id = k.sucursal_id`
const FILTRO = `v.estado = 'emitida' AND ${LOCAL}::date >= $1::date AND ${LOCAL}::date < $2::date AND ($3::int IS NULL OR s.id = $3)`

export async function verReporte(ctx: Contexto, dias: number, sucursalId: number | null): Promise<Reporte> {
  const { db } = ctx
  const hasta = sumarDias(hoy(ctx), 1)
  const desde = sumarDias(hasta, -dias)
  const periodo = [desde, hasta, sucursalId]
  const totales = async (p: unknown[]) => (await una<{ importe: number; ventas: number; margen: number }>(db,
    `SELECT coalesce(sum(v.total), 0)::bigint AS importe, count(*)::int AS ventas,
            coalesce(sum(v.total - (SELECT sum(costo * cantidad) FROM venta_item WHERE venta_id = v.id)), 0)::bigint AS margen
     FROM ${VENTAS} WHERE ${FILTRO}`, p))!
  const ahora = await totales(periodo)
  // Si la farmacia todavía no vendía al empezar el período anterior, comparar contra unos pocos días engaña.
  const desdeAntes = sumarDias(desde, -dias)
  const completo = await una(db, `SELECT 1 FROM ${VENTAS} WHERE ${LOCAL}::date <= $1::date AND ($2::int IS NULL OR s.id = $2) LIMIT 1`, [desdeAntes, sucursalId])
  const antes = completo ? await totales([desdeAntes, desde, sucursalId]) : { importe: 0, ventas: 0, margen: 0 }
  const porDia = new Map((await db.filas<{ fecha: string; importe: number }>(
    `SELECT ${LOCAL}::date AS fecha, sum(v.total)::bigint AS importe FROM ${VENTAS} WHERE ${FILTRO} GROUP BY 1`, periodo)).map((d) => [d.fecha, d.importe]))
  const agrupar = (que: string) => db.filas<{ nombre: string; importe: number; ventas: number }>(
    `SELECT ${que} AS nombre, sum(v.total)::bigint AS importe, count(*)::int AS ventas
     FROM ${VENTAS} JOIN usuario u ON u.id = v.usuario_id WHERE ${FILTRO} GROUP BY 1 ORDER BY 2 DESC`, periodo)
  return {
    ...ahora, importeAntes: antes.importe, ventasAntes: antes.ventas, margenAntes: antes.margen,
    porDia: Array.from({ length: dias }, (_, i) => { const fecha = sumarDias(desde, i); return { fecha, importe: porDia.get(fecha) ?? 0 } }),
    porHora: await db.filas(`SELECT extract(hour FROM ${LOCAL})::int AS hora, count(*)::int AS ventas FROM ${VENTAS} WHERE ${FILTRO} GROUP BY 1 ORDER BY 1`, periodo),
    porSucursal: await agrupar('s.nombre'),
    porVendedor: await agrupar('u.nombre'),
    porMedio: await db.filas(
      `SELECT medio, sum(importe)::bigint AS importe FROM (
         SELECT g.medio, g.importe FROM ${VENTAS} JOIN venta_pago g ON g.venta_id = v.id WHERE ${FILTRO}
         UNION ALL SELECT 'obra_social', v.cobertura FROM ${VENTAS} WHERE ${FILTRO} AND v.cobertura > 0) x GROUP BY 1 ORDER BY 2 DESC`, periodo),
    productos: await db.filas(
      `SELECT p.id AS producto_id, p.nombre, sum(i.cantidad)::int AS unidades, sum(i.precio * i.cantidad - i.descuento)::bigint AS importe,
              sum((i.precio - i.costo) * i.cantidad - i.descuento)::bigint AS margen
       FROM ${VENTAS} JOIN venta_item i ON i.venta_id = v.id JOIN producto p ON p.id = i.producto_id WHERE ${FILTRO} GROUP BY p.id ORDER BY importe DESC LIMIT 10`, periodo),
    quietos: await db.filas(
      `SELECT p.id AS producto_id, p.nombre, sum(e.cantidad)::int AS unidades, (sum(e.cantidad) * p.costo)::bigint AS costo
       FROM existencia e JOIN producto p ON p.id = e.producto_id
       WHERE ($3::int IS NULL OR e.sucursal_id = $3) AND NOT EXISTS (SELECT 1 FROM ${VENTAS} JOIN venta_item i ON i.venta_id = v.id WHERE i.producto_id = p.id AND ${FILTRO})
       GROUP BY p.id HAVING sum(e.cantidad) > 0 ORDER BY costo DESC LIMIT 8`, periodo),
  }
}

/** El buscador general: productos, clientes, encargos por código y ventas por número. */
export async function buscarTodo(ctx: Contexto, texto: string): Promise<Busqueda> {
  const { db, usuario: { sucursalId } } = ctx
  const t = texto.trim().toLowerCase()
  if (!t) return { productos: [], clientes: [], encargos: [], ventas: [] }
  return {
    productos: await db.filas(
      `SELECT p.id, p.nombre, p.droga || ' ' || p.concentracion || ', hay ' || ${sqlDisponible('p.id', '$2', '$3')} AS detalle
       FROM producto p WHERE strpos(lower(p.nombre || ' ' || p.droga || ' ' || p.codigo_barras), $1) > 0 ORDER BY p.nombre LIMIT 6`, [t, sucursalId, hoy(ctx)]),
    clientes: await db.filas(`SELECT id, nombre, 'DNI ' || dni AS detalle FROM cliente WHERE strpos(lower(nombre || ' ' || dni), $1) > 0 ORDER BY nombre LIMIT 5`, [t]),
    encargos: await db.filas(`SELECT id, codigo || ', ' || nombre AS nombre, 'Encargo ' || estado AS detalle FROM encargo WHERE sucursal_id = $2 AND lower(codigo) = $1`, [t, sucursalId]),
    ventas: /^\d{1,9}$/.test(t) ? await db.filas(`SELECT id, 'Venta ' || numero AS nombre, 'Comprobante' AS detalle FROM venta WHERE numero = $1::int`, [t]) : [],
  }
}
