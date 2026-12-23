import type { z } from 'zod'
import type { NuevaCita } from '../../compartido/esquemas.ts'
import type { Agenda, Cita, Servicio } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { anotarEnCaja, turnoAbierto, type MovimientoCaja } from './turnos.ts'

export const listarServicios = (ctx: Contexto) => ctx.db.filas<Servicio>('SELECT id, nombre, minutos, precio FROM servicio ORDER BY nombre')

export async function verAgenda(ctx: Contexto, fecha: string): Promise<Agenda> {
  const citas = await ctx.db.filas<Cita>(
    `SELECT c.id, s.nombre AS servicio, s.precio, c.nombre, c.telefono, c.inicio, c.fin, c.estado, c.nota
     FROM cita c JOIN servicio s ON s.id = c.servicio_id
     WHERE c.sucursal_id = $1 AND (c.inicio AT TIME ZONE 'America/Argentina/Buenos_Aires')::date = $2::date AND c.estado <> 'cancelada' ORDER BY c.inicio`,
    [ctx.usuario.sucursalId, fecha])
  return { servicios: await listarServicios(ctx), citas }
}

/** Hay un solo gabinete por sucursal: dos citas no se pueden pisar. */
export function reservarCita(ctx: Contexto, d: z.infer<typeof NuevaCita>): Promise<{ id: number }> {
  return enTransaccion(ctx, async ({ db, usuario, ahora }) => {
    const servicio = encontrado(await una<{ minutos: number }>(db, 'SELECT minutos FROM servicio WHERE id = $1', [d.servicioId]), 'el servicio')
    const inicio = new Date(`${d.fecha}T${d.hora}:00-03:00`)
    const fin = new Date(inicio.getTime() + servicio.minutos * 60_000)
    if (fin < ahora) throw new ErrorNegocio('Ese horario ya pasó.', 422)
    await db.filas('SELECT id FROM sucursal WHERE id = $1 FOR NO KEY UPDATE', [usuario.sucursalId])
    const ocupada = await una<{ nombre: string }>(db,
      `SELECT nombre FROM cita WHERE sucursal_id = $1 AND estado IN ('reservada', 'atendida') AND inicio < $3 AND fin > $2`, [usuario.sucursalId, inicio, fin])
    if (ocupada) throw new ErrorNegocio(`A esa hora el gabinete está ocupado con ${ocupada.nombre}. Probá otro horario.`)
    return (await una<{ id: number }>(db,
      'INSERT INTO cita (sucursal_id, servicio_id, cliente_id, nombre, telefono, inicio, fin, nota) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id',
      [usuario.sucursalId, d.servicioId, d.clienteId, d.nombre, d.telefono, inicio, fin, d.nota]))!
  })
}

export function atenderCita(ctx: Contexto, id: number, medio: MovimientoCaja['medio']) {
  return enTransaccion(ctx, async (tx) => {
    const { db, usuario } = tx
    const cita = encontrado(await una<{ nombre: string; precio: number; servicio: string }>(db,
      `UPDATE cita c SET estado = 'atendida' FROM servicio s WHERE s.id = c.servicio_id AND c.id = $1 AND c.sucursal_id = $2 AND c.estado = 'reservada'
       RETURNING c.nombre, s.precio, s.nombre AS servicio`, [id, usuario.sucursalId]), 'la cita reservada')
    if (cita.precio === 0) return
    const turno = await turnoAbierto(db, usuario)
    await anotarEnCaja(tx, { turnoId: turno.id, tipo: 'servicio', medio, importe: cita.precio, detalle: `${cita.servicio} de ${cita.nombre}` })
  })
}

export async function cerrarCita(ctx: Contexto, id: number, estado: 'ausente' | 'cancelada') {
  encontrado(await una(ctx.db, `UPDATE cita SET estado = $3 WHERE id = $1 AND sucursal_id = $2 AND estado = 'reservada' RETURNING id`, [id, ctx.usuario.sucursalId, estado]), 'la cita reservada')
}
