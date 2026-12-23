import { sumarBilletes, type Medio } from '../../compartido/reglas.ts'
import type { CajaEstado, Turno, TurnoDetalle } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'

const TURNO = `
  SELECT t.id, c.nombre AS caja, t.caja_id, u.nombre AS usuario, t.usuario_id, s.nombre AS sucursal, c.sucursal_id, t.fondo, t.abierto, t.cerrado,
         t.contado, t.esperado, t.diferencia, t.motivo
  FROM turno t JOIN caja c ON c.id = t.caja_id JOIN usuario u ON u.id = t.usuario_id JOIN sucursal s ON s.id = c.sucursal_id`

export const listarCajas = (ctx: Contexto) => ctx.db.filas<CajaEstado>(
  `SELECT c.id, c.nombre, u.nombre AS ocupada_por FROM caja c
   LEFT JOIN turno t ON t.caja_id = c.id AND t.cerrado IS NULL LEFT JOIN usuario u ON u.id = t.usuario_id WHERE c.sucursal_id = $1 ORDER BY c.id`, [ctx.usuario.sucursalId])

/** Quien atiende la caja ve sus turnos. Titular y farmacéutico ven todos. */
export const listarTurnos = (ctx: Contexto) => ctx.db.filas<Turno>(
  `${TURNO} WHERE c.sucursal_id = $2 AND ($1::int IS NULL OR t.usuario_id = $1) ORDER BY t.cerrado IS NULL DESC, t.abierto DESC LIMIT 100`,
  [ctx.usuario.rol === 'cajero' ? ctx.usuario.id : null, ctx.usuario.sucursalId])

const esperadoEn = async (db: Consulta, turnoId: number, fondo: number) =>
  fondo + (await una<{ total: number }>(db,
    `SELECT coalesce(sum(importe), 0)::bigint AS total FROM movimiento_caja WHERE turno_id = $1 AND medio = 'efectivo'`, [turnoId]))!.total

async function detalle(ctx: Contexto, turno: Turno): Promise<TurnoDetalle> {
  const movimientos = await ctx.db.filas<TurnoDetalle['movimientos'][number]>(
    'SELECT id, tipo, medio, importe, detalle, venta_id, creado FROM movimiento_caja WHERE turno_id = $1 ORDER BY id DESC', [turno.id])
  const totales = turno.cerrado
    ? await ctx.db.filas<{ medio: Medio; importe: number }>(
      'SELECT medio, sum(importe)::bigint AS importe FROM movimiento_caja WHERE turno_id = $1 GROUP BY medio ORDER BY medio', [turno.id])
    : null
  return { ...turno, movimientos, totales }
}

export async function turnoActual(ctx: Contexto): Promise<TurnoDetalle | null> {
  const turno = await una<Turno>(ctx.db, `${TURNO} WHERE t.usuario_id = $1 AND t.cerrado IS NULL`, [ctx.usuario.id])
  return turno ? detalle(ctx, turno) : null
}

export async function verTurno(ctx: Contexto, id: number): Promise<TurnoDetalle> {
  const turno = encontrado(await una<Turno>(ctx.db, `${TURNO} WHERE t.id = $1`, [id]), 'el turno')
  if (ctx.usuario.rol === 'cajero' && turno.usuarioId !== ctx.usuario.id) throw new ErrorNegocio('Ese turno es de otra persona.', 403, 'permiso')
  return detalle(ctx, turno)
}

/** El turno abierto de quien opera. `modo` evita que se cierre la caja mientras se registra una venta. */
export async function turnoAbierto(db: Consulta, usuario: { id: number; sucursalId: number }, modo: 'SHARE' | 'NO KEY UPDATE' = 'SHARE') {
  const turno = await una<{ id: number; fondo: number; sucursalId: number }>(db,
    `SELECT t.id, t.fondo, k.sucursal_id FROM turno t JOIN caja k ON k.id = t.caja_id WHERE t.usuario_id = $1 AND t.cerrado IS NULL FOR ${modo} OF t`, [usuario.id])
  if (!turno) throw new ErrorNegocio('Primero abrí tu turno de caja.', 409, 'sin_turno')
  // Con dos dispositivos se puede estar mirando una sucursal y tener la caja en otra: la plata y el stock tienen que ser de la misma.
  if (turno.sucursalId !== usuario.sucursalId) throw new ErrorNegocio('Tu caja está abierta en otra sucursal. Cambiá a esa sucursal para seguir.', 409, 'otra_sucursal')
  return turno
}

export function abrirTurno(ctx: Contexto, cajaId: number, fondo: number) {
  return enTransaccion(ctx, async ({ db, usuario, ahora }) => {
    encontrado(await una(db, 'SELECT id FROM caja WHERE id = $1 AND sucursal_id = $2 FOR NO KEY UPDATE', [cajaId, usuario.sucursalId]), 'la caja')
    if (await una(db, 'SELECT 1 FROM turno WHERE usuario_id = $1 AND cerrado IS NULL', [usuario.id])) throw new ErrorNegocio('Ya tenés un turno abierto.')
    if (await una(db, 'SELECT 1 FROM turno WHERE caja_id = $1 AND cerrado IS NULL', [cajaId])) throw new ErrorNegocio('Esa caja ya la abrió otra persona.')
    return (await una<{ id: number }>(db,
      'INSERT INTO turno (caja_id, usuario_id, fondo, abierto) VALUES ($1, $2, $3, $4) RETURNING id', [cajaId, usuario.id, fondo, ahora]))!
  })
}

export interface MovimientoCaja {
  turnoId: number
  tipo: 'venta' | 'anulacion' | 'retiro' | 'gasto' | 'ingreso' | 'cobro_cuenta' | 'servicio'
  medio: Exclude<Medio, 'cuenta' | 'puntos'>
  importe: number
  detalle: string
  ventaId?: number
}
export async function anotarEnCaja(ctx: { db: Consulta; usuario: { id: number }; ahora: Date }, m: MovimientoCaja) {
  await ctx.db.filas(
    `INSERT INTO movimiento_caja (turno_id, tipo, medio, importe, detalle, venta_id, usuario_id, creado) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [m.turnoId, m.tipo, m.medio, m.importe, m.detalle, m.ventaId ?? null, ctx.usuario.id, ctx.ahora])
}

export async function efectivoAlcanza(db: Consulta, turno: { id: number; fondo: number }, importe: number) {
  if ((await esperadoEn(db, turno.id, turno.fondo)) < importe) throw new ErrorNegocio('No hay tanto efectivo en la caja.')
}

export function moverCaja(ctx: Contexto, datos: { tipo: 'retiro' | 'gasto' | 'ingreso'; importe: number; detalle: string }) {
  return enTransaccion(ctx, async (tx) => {
    const turno = await turnoAbierto(tx.db, tx.usuario, 'NO KEY UPDATE')
    if (datos.tipo !== 'ingreso') await efectivoAlcanza(tx.db, turno, datos.importe)
    await anotarEnCaja(tx, {
      turnoId: turno.id, tipo: datos.tipo, medio: 'efectivo', detalle: datos.detalle,
      importe: datos.tipo === 'ingreso' ? datos.importe : -datos.importe,
    })
  })
}

/**
 * Cierre a ciegas: si lo contado no coincide, se avisa sin decir cuánto falta o sobra.
 * Quien cierra vuelve a contar o escribe un motivo, y recién ahí ve la diferencia.
 */
export function cerrarTurno(ctx: Contexto, datos: { billetes: Record<string, number>; monedas: number; motivo: string }) {
  return enTransaccion(ctx, async ({ db, usuario, ahora }) => {
    const turno = await turnoAbierto(db, usuario, 'NO KEY UPDATE')
    const contado = sumarBilletes(datos.billetes, datos.monedas)
    const esperado = await esperadoEn(db, turno.id, turno.fondo)
    if (contado !== esperado && !datos.motivo) {
      throw new ErrorNegocio('Lo que contaste no coincide con los movimientos. Contá de nuevo o escribí un motivo para cerrar igual.', 409, 'falta_motivo')
    }
    await db.filas('UPDATE turno SET cerrado = $2, contado = $3, esperado = $4, motivo = $5, billetes = $6 WHERE id = $1',
      [turno.id, ahora, contado, esperado, contado === esperado ? '' : datos.motivo, JSON.stringify({ ...datos.billetes, monedas: datos.monedas })])
    return { id: turno.id }
  })
}
