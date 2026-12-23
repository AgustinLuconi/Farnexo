import type { z } from 'zod'
import type { NuevaPromocion } from '../../compartido/esquemas.ts'
import type { ReglaPromocion } from '../../compartido/reglas.ts'
import type { Promocion } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { hoy, type Contexto } from '../contexto.ts'
import { encontrado } from '../errores.ts'

export const promocionesVigentes = (db: Consulta, fecha: string, club: boolean) =>
  db.filas<ReglaPromocion & { productoId: number | null; laboratorioId: number | null }>(
    `SELECT id, nombre, tipo, valor, producto_id, laboratorio_id FROM promocion
     WHERE activa AND $1::date BETWEEN desde AND hasta AND (NOT solo_club OR $2) ORDER BY id`, [fecha, club])

export const listarPromociones = (ctx: Contexto) => ctx.db.filas<Promocion>(
  `SELECT x.*, coalesce(p.nombre, 'Laboratorio ' || b.nombre) AS alcance, (x.activa AND $1::date BETWEEN x.desde AND x.hasta) AS vigente,
          count(i.id)::int AS usos, coalesce(sum(i.descuento), 0)::bigint AS descontado
   FROM promocion x LEFT JOIN producto p ON p.id = x.producto_id LEFT JOIN laboratorio b ON b.id = x.laboratorio_id
   LEFT JOIN (SELECT i.* FROM venta_item i JOIN venta v ON v.id = i.venta_id WHERE v.estado = 'emitida') i ON i.promocion_id = x.id
   GROUP BY x.id, p.id, b.id ORDER BY vigente DESC, x.id DESC`, [hoy(ctx)])

export const crearPromocion = async (ctx: Contexto, p: z.infer<typeof NuevaPromocion>) => (await una<{ id: number }>(ctx.db,
  `INSERT INTO promocion (nombre, tipo, valor, producto_id, laboratorio_id, desde, hasta, solo_club) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
  [p.nombre, p.tipo, p.valor, p.productoId, p.laboratorioId, p.desde, p.hasta, p.soloClub]))!

export async function activarPromocion(ctx: Contexto, id: number, activa: boolean) {
  encontrado(await una(ctx.db, 'UPDATE promocion SET activa = $2 WHERE id = $1 RETURNING id', [id, activa]), 'la promoción')
}
