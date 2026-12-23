import { sumarDias } from '../../compartido/fechas.ts'
import type { Asiento, Inicio } from '../../compartido/tipos.ts'
import { una } from '../db.ts'
import { hoy, type Contexto } from '../contexto.ts'
import { listarPlanes } from './obras-sociales.ts'
import { sugerencias } from './pedidos.ts'
import { lotesPorVencer } from './stock.ts'
import { listarTratamientos } from './tratamientos.ts'

export const verLibro = (ctx: Contexto, libro: 'recetario' | 'control') => ctx.db.filas<Asiento>(
  `SELECT a.id, a.numero, a.creado, p.nombre AS producto, l.numero AS lote, a.entra, a.sale, a.saldo, a.detalle, u.nombre AS usuario, r.cuir, r.medico
   FROM asiento_libro a JOIN producto p ON p.id = a.producto_id JOIN lote l ON l.id = a.lote_id JOIN usuario u ON u.id = a.usuario_id
   LEFT JOIN receta r ON r.id = a.receta_id WHERE a.libro = $1 AND a.sucursal_id = $2 ORDER BY a.numero DESC LIMIT 300`, [libro, ctx.usuario.sucursalId])

export async function verInicio(ctx: Contexto): Promise<Inicio> {
  const { db, usuario: { sucursalId }, ahora } = ctx
  const dia = hoy(ctx)
  const LOCAL = `(v.creado AT TIME ZONE 'America/Argentina/Buenos_Aires')::date`
  const DE_ACA = 'venta v JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id'
  const ventas = await db.filas<{ fecha: string; cantidad: number; importe: number }>(
    `SELECT ${LOCAL} AS fecha, count(*)::int AS cantidad, sum(v.total)::bigint AS importe
     FROM ${DE_ACA} WHERE v.estado = 'emitida' AND k.sucursal_id = $2 AND ${LOCAL} > $1::date - 7 GROUP BY 1`, [dia, sucursalId])
  const ayer = await una<{ total: number }>(db,
    `SELECT coalesce(sum(v.total), 0)::bigint AS total FROM ${DE_ACA}
     WHERE v.estado = 'emitida' AND k.sucursal_id = $1 AND ${LOCAL} = $2::date - 1 AND v.creado <= $3::timestamptz - interval '1 day'`, [sucursalId, dia, ahora])
  const cuentas = (await una<{ nuevos: number; listos: number; citas: number; transferencias: number }>(db,
    `SELECT (SELECT count(*) FROM encargo WHERE sucursal_id = $1 AND estado IN ('nuevo', 'preparando'))::int AS nuevos,
            (SELECT count(*) FROM encargo WHERE sucursal_id = $1 AND estado = 'listo')::int AS listos,
            (SELECT count(*) FROM cita WHERE sucursal_id = $1 AND estado = 'reservada' AND (inicio AT TIME ZONE 'America/Argentina/Buenos_Aires')::date = $2::date)::int AS citas,
            (SELECT count(*) FROM transferencia WHERE (origen_id = $1 AND estado = 'pedida') OR (destino_id = $1 AND estado = 'enviada'))::int AS transferencias`, [sucursalId, dia]))!
  const porFecha = new Map(ventas.map((v) => [v.fecha, v]))
  const lotes = await lotesPorVencer(ctx)
  const planes = await listarPlanes(ctx)
  const fiado = await una<{ total: number }>(db, 'SELECT coalesce(sum(importe), 0)::bigint AS total FROM movimiento_cliente')
  return {
    ventasHoy: porFecha.get(dia)?.cantidad ?? 0,
    importeHoy: porFecha.get(dia)?.importe ?? 0,
    importeAyerMismaHora: ayer!.total,
    porDia: Array.from({ length: 7 }, (_, i) => {
      const fecha = sumarDias(dia, i - 6)
      return { fecha, importe: porFecha.get(fecha)?.importe ?? 0 }
    }),
    porReponer: (await sugerencias(ctx)).length,
    porVencer: lotes.filter((l) => l.dias >= 0).length,
    vencidos: lotes.filter((l) => l.dias < 0).length,
    recetasUrgentes: planes.filter((p) => p.diasRestantes !== null && p.diasRestantes <= 7).reduce((t, p) => t + p.pendientes, 0),
    encargosPorPreparar: cuentas.nuevos,
    encargosListos: cuentas.listos,
    tratamientosPorTerminar: (await listarTratamientos(ctx)).filter((t) => t.dias <= 7 && !t.avisado).length,
    citasHoy: cuentas.citas,
    transferencias: cuentas.transferencias,
    porCobrarObrasSociales: planes.reduce((t, p) => t + p.importePendiente + p.importePresentado, 0),
    fiado: fiado!.total,
  }
}
