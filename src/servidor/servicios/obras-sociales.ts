import type { z } from 'zod'
import type { CobroPresentacion, Plan as EsquemaPlan } from '../../compartido/esquemas.ts'
import { diasEntre } from '../../compartido/fechas.ts'
import type { Presentacion, PresentacionDetalle, RecetaResumen, ResumenPlan } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { enTransaccion, hoy, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { buscarPlan } from './ventas.ts'

const DIA_VENTA = `(v.creado AT TIME ZONE 'America/Argentina/Buenos_Aires')::date`

export async function listarPlanes(ctx: Contexto): Promise<ResumenPlan[]> {
  const filas = await ctx.db.filas<Omit<ResumenPlan, 'diasRestantes'> & { primera: string | null }>(
    `SELECT p.*, o.nombre AS obra_social,
            count(r.id) FILTER (WHERE r.estado = 'pendiente')::int AS pendientes,
            coalesce(sum(r.cobertura) FILTER (WHERE r.estado = 'pendiente'), 0)::bigint AS importe_pendiente,
            coalesce(sum(r.cobertura) FILTER (WHERE r.estado = 'presentada'), 0)::bigint AS importe_presentado,
            min(${DIA_VENTA}) FILTER (WHERE r.estado = 'pendiente') AS primera
     FROM plan p JOIN obra_social o ON o.id = p.obra_social_id
     LEFT JOIN receta r ON r.plan_id = p.id LEFT JOIN venta v ON v.id = r.venta_id
     GROUP BY p.id, o.id ORDER BY o.nombre, p.nombre`)
  return filas.map(({ primera, ...f }) => ({ ...f, diasRestantes: primera ? f.diasPresentar - diasEntre(primera, hoy(ctx)) : null }))
}

export async function guardarPlan(ctx: Contexto, id: number, p: z.infer<typeof EsquemaPlan>) {
  encontrado(await una(ctx.db,
    `UPDATE plan SET cobertura = $2, cobertura_cronica = $3, dias_validez = $4, max_productos = $5, max_envases = $6, dias_presentar = $7, pide_token = $8
     WHERE id = $1 RETURNING id`,
    [id, p.cobertura, p.coberturaCronica, p.diasValidez, p.maxProductos, p.maxEnvases, p.diasPresentar, p.pideToken]), 'el plan')
}

const RECETA = `
  SELECT r.id, r.venta_id, r.cuir, r.fecha, coalesce(c.nombre, r.retira_nombre) AS paciente, r.afiliado, r.autorizacion, r.cobertura, r.estado, v.creado,
         (p.dias_presentar - ($1::date - ${DIA_VENTA}))::int AS dias_restantes,
         (SELECT x.motivo_debito FROM presentacion_receta x WHERE x.receta_id = r.id ORDER BY x.presentacion_id DESC LIMIT 1) AS motivo_debito
  FROM receta r JOIN venta v ON v.id = r.venta_id JOIN plan p ON p.id = r.plan_id LEFT JOIN cliente c ON c.id = v.cliente_id`

/** Recetas de un plan que todavía dan trabajo: las que faltan presentar y las debitadas que se pueden corregir. */
export const recetasDelPlan = (ctx: Contexto, planId: number) => ctx.db.filas<RecetaResumen>(
  `${RECETA} WHERE r.plan_id = $2 AND r.estado IN ('pendiente', 'debitada') ORDER BY v.creado`, [hoy(ctx), planId])

const PRESENTACION = `
  SELECT s.id, o.nombre || ' ' || p.nombre AS plan, s.total, s.debitado, s.creado, s.cobrado,
         (SELECT count(*) FROM presentacion_receta WHERE presentacion_id = s.id)::int AS recetas
  FROM presentacion s JOIN plan p ON p.id = s.plan_id JOIN obra_social o ON o.id = p.obra_social_id`

export const listarPresentaciones = (ctx: Contexto) => ctx.db.filas<Presentacion>(`${PRESENTACION} ORDER BY s.cobrado IS NULL DESC, s.id DESC LIMIT 100`)

export async function verPresentacion(ctx: Contexto, id: number): Promise<PresentacionDetalle> {
  const presentacion = encontrado(await una<Presentacion>(ctx.db, `${PRESENTACION} WHERE s.id = $1`, [id]), 'la presentación')
  // El motivo es el de esta presentación, no el de la última vez que se presentó la receta.
  const detalle = await ctx.db.filas<RecetaResumen & { motivoPropio: string | null }>(
    `SELECT q.*, x.motivo_debito AS motivo_propio FROM (${RECETA}) q JOIN presentacion_receta x ON x.receta_id = q.id
     WHERE x.presentacion_id = $2 ORDER BY q.creado`, [hoy(ctx), id])
  return { ...presentacion, detalle: detalle.map(({ motivoPropio, ...r }) => ({ ...r, motivoDebito: motivoPropio })) }
}

export function presentar(ctx: Contexto, planId: number, recetas: number[]): Promise<{ id: number }> {
  return enTransaccion(ctx, async ({ db, ahora }) => {
    await buscarPlan(db, planId)
    const elegidas = await db.filas<{ id: number; cobertura: number }>(
      `SELECT id, cobertura FROM receta WHERE id = ANY($1::int[]) AND plan_id = $2 AND estado IN ('pendiente', 'debitada') ORDER BY id FOR NO KEY UPDATE`, [recetas, planId])
    if (elegidas.length !== new Set(recetas).size) throw new ErrorNegocio('Alguna receta ya se presentó o es de otro plan. Actualizá la lista.')
    const { id } = (await una<{ id: number }>(db, 'INSERT INTO presentacion (plan_id, total, creado) VALUES ($1, $2, $3) RETURNING id',
      [planId, elegidas.reduce((t, r) => t + r.cobertura, 0), ahora]))!
    for (const r of elegidas) await db.filas('INSERT INTO presentacion_receta (presentacion_id, receta_id, importe) VALUES ($1, $2, $3)', [id, r.id, r.cobertura])
    await db.filas(`UPDATE receta SET estado = 'presentada' WHERE id = ANY($1::int[])`, [elegidas.map((r) => r.id)])
    return { id }
  })
}

/** Registra el pago de la obra social. Lo debitado vuelve a la lista si se puede refacturar, o queda como pérdida. */
export function cobrarPresentacion(ctx: Contexto, id: number, { debitos }: z.infer<typeof CobroPresentacion>) {
  return enTransaccion(ctx, async ({ db, ahora }) => {
    const presentacion = encontrado(await una<{ cobrado: string | null }>(db, 'SELECT cobrado FROM presentacion WHERE id = $1 FOR NO KEY UPDATE', [id]), 'la presentación')
    if (presentacion.cobrado) throw new ErrorNegocio('Esa presentación ya está cobrada.')
    if (new Set(debitos.map((d) => d.recetaId)).size !== debitos.length) throw new ErrorNegocio('Hay una receta repetida en los débitos.', 422)
    await db.filas(`UPDATE receta SET estado = 'cobrada' WHERE id IN (SELECT receta_id FROM presentacion_receta WHERE presentacion_id = $1)`, [id])
    let debitado = 0
    for (const d of debitos) {
      const fila = encontrado(await una<{ importe: number }>(db,
        'UPDATE presentacion_receta SET motivo_debito = $3 WHERE presentacion_id = $1 AND receta_id = $2 RETURNING importe', [id, d.recetaId, d.motivo]), 'la receta en la presentación')
      await db.filas('UPDATE receta SET estado = $2 WHERE id = $1', [d.recetaId, d.refacturable ? 'debitada' : 'perdida'])
      debitado += fila.importe
    }
    await db.filas('UPDATE presentacion SET cobrado = $2, debitado = $3 WHERE id = $1', [id, ahora, debitado])
    return { debitado }
  })
}
