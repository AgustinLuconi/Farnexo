import type { z } from 'zod'
import type { Cliente, PagoCliente } from '../../compartido/esquemas.ts'
import { pesos } from '../../compartido/dinero.ts'
import type { ClienteDetalle, ClienteResumen } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { listarTratamientos } from './tratamientos.ts'
import { anotarEnCaja, turnoAbierto } from './turnos.ts'
import { listarVentas } from './ventas.ts'

export const saldoCliente = async (db: Consulta, id: number) =>
  (await una<{ saldo: number }>(db, 'SELECT coalesce(sum(importe), 0)::bigint AS saldo FROM movimiento_cliente WHERE cliente_id = $1', [id]))!.saldo

export const puntosDe = async (db: Consulta, id: number) =>
  (await una<{ puntos: number }>(db, 'SELECT coalesce(sum(puntos), 0)::int AS puntos FROM movimiento_puntos WHERE cliente_id = $1', [id]))!.puntos

const RESUMEN = `
  SELECT c.id, c.nombre, c.dni, c.telefono, c.limite_credito, c.club, c.acepta_avisos,
         coalesce((SELECT sum(puntos) FROM movimiento_puntos WHERE cliente_id = c.id), 0)::int AS puntos,
         coalesce((SELECT sum(importe) FROM movimiento_cliente WHERE cliente_id = c.id), 0)::bigint AS saldo,
         coalesce((SELECT json_agg(json_build_object('planId', p.id, 'plan', o.nombre || ' ' || p.nombre, 'numero', a.numero) ORDER BY o.nombre)
                   FROM afiliacion a JOIN plan p ON p.id = a.plan_id JOIN obra_social o ON o.id = p.obra_social_id
                   WHERE a.cliente_id = c.id), '[]') AS afiliaciones
  FROM cliente c`

export const listarClientes = (ctx: Contexto, texto = '') => ctx.db.filas<ClienteResumen>(
  `${RESUMEN} WHERE strpos(lower(c.nombre || ' ' || c.dni), lower($1)) > 0 ORDER BY c.nombre LIMIT 200`, [texto.trim()])

export async function verCliente(ctx: Contexto, id: number): Promise<ClienteDetalle> {
  const cliente = encontrado(await una<ClienteResumen>(ctx.db, `${RESUMEN} WHERE c.id = $1`, [id]), 'el cliente')
  const movimientos = await ctx.db.filas<ClienteDetalle['movimientos'][number]>(
    'SELECT id, importe, detalle, creado FROM movimiento_cliente WHERE cliente_id = $1 ORDER BY id DESC LIMIT 50', [id])
  const paraSeguir = await ctx.db.filas<ClienteDetalle['paraSeguir'][number]>(
    `SELECT DISTINCT p.id, p.nombre FROM venta v JOIN venta_item i ON i.venta_id = v.id JOIN producto p ON p.id = i.producto_id
     WHERE v.cliente_id = $1 AND v.estado = 'emitida' AND p.cronico
       AND NOT EXISTS (SELECT 1 FROM tratamiento t WHERE t.cliente_id = $1 AND t.producto_id = p.id AND t.activo) ORDER BY p.nombre`, [id])
  return { ...cliente, movimientos, compras: await listarVentas(ctx, id), tratamientos: await listarTratamientos(ctx, id), paraSeguir }
}

export function guardarCliente(ctx: Contexto, id: number | null, c: z.infer<typeof Cliente>): Promise<{ id: number }> {
  return enTransaccion(ctx, async ({ db }) => {
    if (await una(db, 'SELECT 1 FROM cliente WHERE dni = $1 AND id <> $2', [c.dni, id ?? 0])) throw new ErrorNegocio('Ya hay un cliente con ese DNI.')
    const datos = [c.nombre, c.dni, c.telefono, c.limiteCredito, c.club, c.aceptaAvisos]
    const guardado = encontrado(id
      ? await una<{ id: number }>(db, 'UPDATE cliente SET nombre = $1, dni = $2, telefono = $3, limite_credito = $4, club = $5, acepta_avisos = $6 WHERE id = $7 RETURNING id', [...datos, id])
      : await una<{ id: number }>(db, 'INSERT INTO cliente (nombre, dni, telefono, limite_credito, club, acepta_avisos) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id', datos), 'el cliente')
    await db.filas('DELETE FROM afiliacion WHERE cliente_id = $1', [guardado.id])
    for (const a of c.afiliaciones) {
      await db.filas(`INSERT INTO afiliacion (cliente_id, plan_id, numero) VALUES ($1, $2, $3)
                      ON CONFLICT (cliente_id, plan_id) DO UPDATE SET numero = excluded.numero`, [guardado.id, a.planId, a.numero])
    }
    return guardado
  })
}

export function cobrarCuenta(ctx: Contexto, id: number, pago: z.infer<typeof PagoCliente>) {
  return enTransaccion(ctx, async (tx) => {
    const turno = await turnoAbierto(tx.db, tx.usuario)
    const cliente = encontrado(await una<{ nombre: string }>(tx.db, 'SELECT nombre FROM cliente WHERE id = $1 FOR NO KEY UPDATE', [id]), 'el cliente')
    const saldo = await saldoCliente(tx.db, id)
    if (saldo <= 0) throw new ErrorNegocio('El cliente no debe nada.', 422)
    if (pago.importe > saldo) throw new ErrorNegocio(`El cliente debe ${pesos(saldo)}. No se puede cobrar más que eso.`, 422)
    await tx.db.filas('INSERT INTO movimiento_cliente (cliente_id, importe, detalle, creado) VALUES ($1, $2, $3, $4)', [id, -pago.importe, 'Pago', tx.ahora])
    await anotarEnCaja(tx, { turnoId: turno.id, tipo: 'cobro_cuenta', medio: pago.medio, importe: pago.importe, detalle: `Pago de ${cliente.nombre}` })
  })
}
