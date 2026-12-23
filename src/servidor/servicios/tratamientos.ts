import type { z } from 'zod'
import type { NuevoTratamiento } from '../../compartido/esquemas.ts'
import { diasEntre, sumarDias } from '../../compartido/fechas.ts'
import { diasQueDura } from '../../compartido/reglas.ts'
import type { Tratamiento } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { hoy, sqlDisponible, type Contexto } from '../contexto.ts'
import { encontrado } from '../errores.ts'
import { crearEncargo } from './encargos.ts'

type Fila = Omit<Tratamiento, 'hasta' | 'dias'> & { ultima: string; unidades: number }

/** Quién se queda sin medicación y cuándo, según su última compra. Primero lo más urgente. */
export async function listarTratamientos(ctx: Contexto, clienteId: number | null = null): Promise<Tratamiento[]> {
  const filas = await ctx.db.filas<Fila>(
    `SELECT t.id, t.cliente_id, c.nombre AS cliente, c.telefono, c.acepta_avisos, t.producto_id, p.nombre AS producto, t.por_dia, t.avisado,
            coalesce(u.fecha, t.desde) AS ultima, coalesce(u.unidades, 0)::int AS unidades, ${sqlDisponible('p.id', '$2', '$3')} AS disponible
     FROM tratamiento t JOIN cliente c ON c.id = t.cliente_id JOIN producto p ON p.id = t.producto_id
     LEFT JOIN LATERAL (
       SELECT (v.creado AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS fecha, i.cantidad * p.unidades AS unidades
       FROM venta v JOIN venta_item i ON i.venta_id = v.id
       WHERE v.cliente_id = t.cliente_id AND i.producto_id = t.producto_id AND v.estado = 'emitida' ORDER BY v.id DESC LIMIT 1) u ON true
     WHERE t.activo AND ($1::int IS NULL OR t.cliente_id = $1)`, [clienteId, ctx.usuario.sucursalId, hoy(ctx)])
  return filas.map(({ ultima, unidades, ...f }) => {
    const hasta = sumarDias(ultima, diasQueDura(unidades, f.porDia))
    return { ...f, hasta, dias: diasEntre(hoy(ctx), hasta) }
  }).sort((a, b) => a.dias - b.dias || a.cliente.localeCompare(b.cliente))
}

export async function seguirTratamiento(ctx: Contexto, t: z.infer<typeof NuevoTratamiento>) {
  return (await una<{ id: number }>(ctx.db,
    `INSERT INTO tratamiento (cliente_id, producto_id, por_dia, desde) VALUES ($1, $2, $3, $4)
     ON CONFLICT (cliente_id, producto_id) DO UPDATE SET por_dia = excluded.por_dia, activo = true, avisado = NULL RETURNING id`,
    [t.clienteId, t.productoId, t.porDia, hoy(ctx)]))!
}

export async function dejarDeSeguir(ctx: Contexto, id: number) {
  encontrado(await una(ctx.db, 'UPDATE tratamiento SET activo = false WHERE id = $1 RETURNING id', [id]), 'el tratamiento')
}

export async function marcarAvisado(ctx: Contexto, id: number) {
  encontrado(await una(ctx.db, 'UPDATE tratamiento SET avisado = $2 WHERE id = $1 RETURNING id', [id, ctx.ahora]), 'el tratamiento')
}

/** Deja armado el encargo de la próxima compra, para mañana a esta hora. */
export async function encargarTratamiento(ctx: Contexto, id: number) {
  const t = encontrado(await una<{ clienteId: number; nombre: string; telefono: string; productoId: number }>(ctx.db,
    'SELECT t.cliente_id, c.nombre, c.telefono, t.producto_id FROM tratamiento t JOIN cliente c ON c.id = t.cliente_id WHERE t.id = $1', [id]), 'el tratamiento')
  return crearEncargo(ctx, {
    clienteId: t.clienteId, nombre: t.nombre, telefono: t.telefono, canal: 'tratamiento', nota: 'Repetición del tratamiento. Pedir receta nueva.',
    minutos: 24 * 60, items: [{ productoId: t.productoId, cantidad: 1 }],
  })
}
