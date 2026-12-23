import type { Venta } from '../../compartido/esquemas.ts'
import { calcularRenglon, problemasDeReceta, exigeReceta, repartirEnLotes, type Condicion } from '../../compartido/reglas.ts'
import { pesos, porcentaje } from '../../compartido/dinero.ts'
import type { CotizacionRespuesta, Plan, VentaDetalle, VentaResumen } from '../../compartido/tipos.ts'
import { una, type Consulta } from '../db.ts'
import { enTransaccion, hoy, siguienteNumero, sqlDisponible, type Contexto, type EnTransaccion } from '../contexto.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'
import { pedirCae } from '../simulados/facturador.ts'
import { validarReceta } from '../simulados/validador.ts'
import { puntosDe, saldoCliente } from './clientes.ts'
import { leerConfiguracion } from './configuracion.ts'
import { promocionesVigentes } from './promociones.ts'
import { bloquearProductos, lotesDe, moverStock } from './stock.ts'
import { anotarEnCaja, efectivoAlcanza, turnoAbierto } from './turnos.ts'

type DatosCotizacion = Omit<Venta, 'clave' | 'pagos'>

export async function buscarPlan(db: Consulta, id: number): Promise<Plan> {
  return encontrado(await una<Plan>(db,
    'SELECT p.*, o.nombre AS obra_social FROM plan p JOIN obra_social o ON o.id = p.obra_social_id WHERE p.id = $1', [id]), 'el plan')
}

/** Calcula importes y junta todo lo que impide vender. No guarda nada. */
async function calcular(ctx: Contexto | EnTransaccion, datos: DatosCotizacion) {
  const { db, usuario: { sucursalId } } = ctx
  if (new Set(datos.items.map((i) => i.productoId)).size !== datos.items.length) throw new ErrorNegocio('Hay un producto repetido en la venta.', 422)
  const productos = new Map((await db.filas<{ id: number; nombre: string; precio: number; condicion: Condicion; cronico: boolean; costo: number; laboratorioId: number; disponible: number; enOtras: string }>(
    // Lo reservado para el encargo que se está entregando sí se puede vender.
    `SELECT p.id, p.nombre, p.precio, p.condicion, p.cronico, p.costo, p.laboratorio_id,
            ${sqlDisponible('p.id', '$3', '$2')} + coalesce((SELECT i.cantidad FROM encargo_item i JOIN encargo e ON e.id = i.encargo_id
              WHERE e.id = $4 AND e.sucursal_id = $3 AND e.estado IN ('preparando', 'listo') AND i.producto_id = p.id), 0) AS disponible,
            coalesce((SELECT string_agg(s.nombre || ' (' || x.libre || ')', ', ' ORDER BY s.nombre) FROM sucursal s,
              LATERAL (SELECT ${sqlDisponible('p.id', 's.id', '$2')} AS libre) x WHERE s.id <> $3 AND x.libre > 0), '') AS en_otras
     FROM producto p WHERE p.id = ANY($1::int[])`, [datos.items.map((i) => i.productoId), hoy(ctx), sucursalId, datos.encargoId])).map((p) => [p.id, p]))
  const plan = datos.planId ? await buscarPlan(db, datos.planId) : null

  const club = datos.clienteId ? (await una<{ club: boolean }>(db, 'SELECT club FROM cliente WHERE id = $1', [datos.clienteId]))?.club ?? false : false
  const promociones = await promocionesVigentes(db, hoy(ctx), club)
  const renglones = datos.items.map(({ productoId, cantidad }) => {
    const { cronico, id: _, laboratorioId, ...p } = encontrado(productos.get(productoId), 'un producto')
    const propias = promociones.filter((x) => x.productoId === productoId || x.laboratorioId === laboratorioId)
    return { productoId, cantidad, ...p, ...calcularRenglon({ ...p, cronico, cantidad }, plan, propias) }
  })
  const sumar = (clave: 'subtotal' | 'descuento' | 'cobertura' | 'aCargo') => renglones.reduce((t, r) => t + r[clave], 0)

  const problemas = problemasDeReceta(renglones, datos.receta, plan, hoy(ctx))
  for (const r of renglones) {
    if (r.cantidad > r.disponible) problemas.push(`De ${r.nombre} ${r.disponible <= 0 ? 'no queda' : `quedan ${r.disponible}`} y pediste ${r.cantidad}.${r.enOtras && ` Hay en ${r.enOtras}.`}`)
  }
  if (plan && !datos.clienteId) problemas.push('Elegí el cliente: la obra social necesita su número de afiliado.')
  else if (plan && !(await una(db, 'SELECT 1 FROM afiliacion WHERE cliente_id = $1 AND plan_id = $2', [datos.clienteId, plan.id]))) {
    problemas.push('El cliente no está afiliado a ese plan.')
  }
  if (datos.receta && (await una(db, `SELECT 1 FROM receta WHERE cuir = $1 AND estado <> 'anulada'`, [datos.receta.cuir]))) {
    problemas.push('Esa receta ya se usó en otra venta.')
  }
  // Los puntos se ganan solo con venta libre: los medicamentos con receta no entran en el club.
  const libre = renglones.filter((r) => !exigeReceta(r.condicion)).reduce((t, r) => t + r.subtotal, 0)
  const { puntosPct } = await leerConfiguracion(db)
  const puntosQueSuma = club ? Math.floor(porcentaje(libre, puntosPct) / 100) : 0
  return { renglones, libre, puntosQueSuma, total: sumar('subtotal'), descuento: sumar('descuento'), cobertura: sumar('cobertura'), aCargo: sumar('aCargo'), problemas, plan }
}

export async function cotizar(ctx: Contexto, datos: DatosCotizacion): Promise<CotizacionRespuesta> {
  const { plan: _, renglones, ...resto } = await calcular(ctx, datos)
  // El costo no sale del servidor en la venta: quien atiende no lo necesita.
  return { ...resto, renglones: renglones.map(({ costo: _c, promocionId: _p, ...r }) => r) }
}

/**
 * Registra una venta completa: baja los lotes, suma a la caja, deja la receta lista para presentar y escribe el libro.
 * Todo entra junto o no entra nada.
 */
export async function vender(ctx: Contexto, datos: Venta): Promise<{ id: number; numero: number }> {
  const buscarRepetida = () => una<{ id: number; numero: number }>(ctx.db, 'SELECT id, numero FROM venta WHERE clave = $1', [datos.clave])
  const repetida = await buscarRepetida()
  if (repetida) return repetida
  try {
    return await registrar(ctx, datos)
  } catch (error) {
    // Doble toque en "Cobrar": si el otro pedido ya la registró, se responde con esa misma venta.
    const gemela = await buscarRepetida()
    if (gemela) return gemela
    throw error
  }
}

async function registrar(ctx: Contexto, datos: Venta): Promise<{ id: number; numero: number }> {
  // Los servicios externos se consultan antes de bloquear nada en la base.
  const previa = await calcular(ctx, datos)
  if (previa.problemas.length) throw new ErrorNegocio(previa.problemas.join(' '), 422)
  const llevaReceta = previa.renglones.some((r) => exigeReceta(r.condicion))
  let afiliado = ''
  let autorizacion = ''
  if (previa.plan && datos.receta) {
    afiliado = (await una<{ numero: string }>(ctx.db, 'SELECT numero FROM afiliacion WHERE cliente_id = $1 AND plan_id = $2', [datos.clienteId, datos.planId]))!.numero
    autorizacion = (await validarReceta({
      plan: previa.plan.nombre, afiliado, cuir: datos.receta.cuir, pideToken: previa.plan.pideToken, token: datos.receta.token,
    })).autorizacion
  }

  return enTransaccion(ctx, async (tx) => {
    const { db, usuario, ahora } = tx
    const turno = await turnoAbierto(db, usuario)
    await bloquearProductos(db, datos.items.map((i) => i.productoId))
    // Con los productos bloqueados se calcula otra vez: el stock o el precio pudieron cambiar recién.
    const v = await calcular(tx, datos)
    if (v.problemas.length) throw new ErrorNegocio(v.problemas.join(' '), 422)
    await controlarPagos(tx, datos, v.aCargo, v.libre)
    if (datos.encargoId) await controlarEncargo(tx, datos.encargoId, datos.items)

    const numero = await siguienteNumero(db, 'comprobante')
    const cae = await pedirCae({ numero, importe: v.aCargo })
    const { id } = (await una<{ id: number }>(db,
      `INSERT INTO venta (clave, numero, turno_id, usuario_id, cliente_id, total, cobertura, a_cargo, cae_simulado, creado, descuento)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [datos.clave, numero, turno.id, usuario.id, datos.clienteId, v.total, v.cobertura, v.aCargo, cae, ahora, v.descuento]))!

    let recetaId: number | undefined
    if (llevaReceta && datos.receta) {
      const r = datos.receta
      recetaId = (await una<{ id: number }>(db,
        `INSERT INTO receta (venta_id, cuir, fecha, medico, matricula, retira_nombre, retira_dni, plan_id, afiliado, autorizacion, cobertura, estado)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
        [id, r.cuir, r.fecha, r.medico, r.matricula, r.retiraNombre, r.retiraDni, datos.planId, afiliado, autorizacion, v.cobertura,
          v.plan ? 'pendiente' : 'sin_plan']))!.id
    }

    for (const r of v.renglones) {
      await db.filas('INSERT INTO venta_item (venta_id, producto_id, cantidad, precio, cobertura_pct, cobertura, descuento, promocion_id, costo) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
        [id, r.productoId, r.cantidad, r.precio, r.coberturaPct, r.cobertura, r.descuento, r.promocionId, r.costo])
      const reparto = repartirEnLotes(await lotesDe(db, r.productoId, usuario.sucursalId), r.cantidad, hoy(tx))
      if (!reparto) throw new ErrorNegocio(`No alcanza el stock de ${r.nombre}.`)
      for (const l of reparto) {
        await moverStock(tx, { loteId: l.loteId, cantidad: -l.cantidad, tipo: 'venta', detalle: `Venta ${numero}`, ventaId: id, recetaId })
      }
    }

    for (const p of datos.pagos) {
      await db.filas('INSERT INTO venta_pago (venta_id, medio, importe) VALUES ($1, $2, $3)', [id, p.medio, p.importe])
      if (p.medio === 'cuenta') await anotarEnCuenta(tx, datos.clienteId!, p.importe, `Venta ${numero}`, id)
      else if (p.medio === 'puntos') await anotarPuntos(tx, datos.clienteId!, -p.importe / 100, `Canje en la venta ${numero}`, id)
      else await anotarEnCaja(tx, { turnoId: turno.id, tipo: 'venta', medio: p.medio, importe: p.importe, detalle: `Venta ${numero}`, ventaId: id })
    }
    // Lo que se paga con puntos no vuelve a sumar puntos.
    const conPuntos = datos.pagos.some((p) => p.medio === 'puntos')
    if (v.puntosQueSuma > 0 && !conPuntos) await anotarPuntos(tx, datos.clienteId!, v.puntosQueSuma, `Venta ${numero}`, id)
    if (datos.encargoId) await db.filas(`UPDATE encargo SET estado = 'entregado', venta_id = $2 WHERE id = $1`, [datos.encargoId, id])
    return { id, numero }
  })
}

async function anotarEnCuenta(ctx: EnTransaccion, clienteId: number, importe: number, detalle: string, ventaId: number) {
  await ctx.db.filas('INSERT INTO movimiento_cliente (cliente_id, importe, detalle, venta_id, creado) VALUES ($1, $2, $3, $4, $5)',
    [clienteId, importe, detalle, ventaId, ctx.ahora])
}

async function anotarPuntos(ctx: EnTransaccion, clienteId: number, puntos: number, detalle: string, ventaId: number) {
  await ctx.db.filas('INSERT INTO movimiento_puntos (cliente_id, puntos, detalle, venta_id, creado) VALUES ($1, $2, $3, $4, $5)',
    [clienteId, puntos, detalle, ventaId, ctx.ahora])
}

async function controlarEncargo({ db, usuario }: EnTransaccion, id: number, items: Venta['items']) {
  const encargo = encontrado(await una<{ estado: string }>(db, 'SELECT estado FROM encargo WHERE id = $1 AND sucursal_id = $2 FOR NO KEY UPDATE', [id, usuario.sucursalId]), 'el encargo')
  if (encargo.estado !== 'listo') throw new ErrorNegocio('El encargo todavía no está listo para entregar.')
  for (const i of await db.filas<{ productoId: number; nombre: string; cantidad: number }>('SELECT i.producto_id, p.nombre, i.cantidad FROM encargo_item i JOIN producto p ON p.id = i.producto_id WHERE i.encargo_id = $1', [id])) {
    const lleva = items.find((x) => x.productoId === i.productoId)?.cantidad ?? 0
    if (lleva < i.cantidad) throw new ErrorNegocio(`Al encargo le falta ${i.nombre}: se prepararon ${i.cantidad} y la venta lleva ${lleva}. Si no lo quiere, cancelá el encargo y vendé el resto.`, 422)
  }
}

async function controlarPagos({ db }: EnTransaccion, datos: Venta, aCargo: number, libre: number) {
  if (new Set(datos.pagos.map((p) => p.medio)).size !== datos.pagos.length) throw new ErrorNegocio('Hay un medio de pago repetido.', 422)
  const pagado = datos.pagos.reduce((t, p) => t + p.importe, 0)
  if (pagado !== aCargo) throw new ErrorNegocio(`Los pagos suman ${pesos(pagado)} y el cliente tiene que pagar ${pesos(aCargo)}.`, 422)
  const { montoIdentificar } = await leerConfiguracion(db)
  if (aCargo >= montoIdentificar && !datos.clienteId) {
    throw new ErrorNegocio(`Desde ${pesos(montoIdentificar)} hay que identificar a quien compra. Elegí el cliente.`, 422)
  }
  const puntos = datos.pagos.find((p) => p.medio === 'puntos')
  if (puntos) {
    if (!datos.clienteId) throw new ErrorNegocio('Para usar puntos elegí el cliente.', 422)
    if (puntos.importe % 100 !== 0) throw new ErrorNegocio('Los puntos se usan enteros: cada uno vale un peso.', 422)
    if (puntos.importe > libre) throw new ErrorNegocio(`Los puntos pagan solo productos de venta libre: hasta ${pesos(libre)}.`, 422)
    await db.filas('SELECT id FROM cliente WHERE id = $1 FOR NO KEY UPDATE', [datos.clienteId])
    const saldo = await puntosDe(db, datos.clienteId)
    if (saldo * 100 < puntos.importe) throw new ErrorNegocio(`El cliente tiene ${saldo} puntos.`, 422)
  }
  const aCuenta = datos.pagos.find((p) => p.medio === 'cuenta')
  if (!aCuenta) return
  if (!datos.clienteId) throw new ErrorNegocio('Para anotar en cuenta corriente elegí el cliente.', 422)
  const cliente = (await una<{ limiteCredito: number }>(db, 'SELECT limite_credito FROM cliente WHERE id = $1 FOR NO KEY UPDATE', [datos.clienteId]))!
  const saldo = await saldoCliente(db, datos.clienteId)
  if (saldo + aCuenta.importe > cliente.limiteCredito) {
    throw new ErrorNegocio(`Supera el límite de la cuenta: debe ${pesos(saldo)} y su límite es ${pesos(cliente.limiteCredito)}.`, 422)
  }
}

/** Devuelve cada unidad al lote del que salió y revierte caja, cuenta y receta con movimientos nuevos. */
export function anularVenta(ctx: Contexto, id: number, motivo: string) {
  return enTransaccion(ctx, async (tx) => {
    const { db, usuario } = tx
    const turno = await turnoAbierto(db, usuario, 'NO KEY UPDATE')
    const venta = encontrado(await una<{ numero: number; estado: string; clienteId: number }>(db,
      `SELECT v.numero, v.estado, v.cliente_id FROM venta v JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id
       WHERE v.id = $1 AND k.sucursal_id = $2 FOR NO KEY UPDATE OF v`, [id, usuario.sucursalId]), 'la venta en esta sucursal')
    if (venta.estado === 'anulada') throw new ErrorNegocio('Esa venta ya estaba anulada.')
    const receta = await una<{ id: number; estado: string }>(db, 'SELECT id, estado FROM receta WHERE venta_id = $1 FOR NO KEY UPDATE', [id])
    if (receta && !['pendiente', 'sin_plan'].includes(receta.estado)) {
      throw new ErrorNegocio('No se puede anular: la receta ya se presentó a la obra social.')
    }

    const movimientos = await db.filas<{ loteId: number; productoId: number; cantidad: number }>(
      `SELECT m.lote_id, l.producto_id, m.cantidad FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id
       WHERE m.venta_id = $1 AND m.tipo = 'venta' ORDER BY m.id`, [id])
    await bloquearProductos(db, movimientos.map((m) => m.productoId))
    if (venta.clienteId) await db.filas('SELECT id FROM cliente WHERE id = $1 FOR NO KEY UPDATE', [venta.clienteId])
    const detalle = `Anulación de la venta ${venta.numero}`
    for (const m of movimientos) {
      await moverStock(tx, { loteId: m.loteId, cantidad: -m.cantidad, tipo: 'anulacion', detalle, ventaId: id, recetaId: receta?.id })
    }

    for (const p of await db.filas<Venta['pagos'][number]>('SELECT medio, importe FROM venta_pago WHERE venta_id = $1', [id])) {
      if (p.medio === 'cuenta') await anotarEnCuenta(tx, venta.clienteId, -p.importe, detalle, id)
      else if (p.medio !== 'puntos') {
        if (p.medio === 'efectivo') await efectivoAlcanza(db, turno, p.importe)
        await anotarEnCaja(tx, { turnoId: turno.id, tipo: 'anulacion', medio: p.medio, importe: -p.importe, detalle, ventaId: id })
      }
    }
    for (const m of await db.filas<{ puntos: number }>('SELECT puntos FROM movimiento_puntos WHERE venta_id = $1 ORDER BY id', [id])) {
      await anotarPuntos(tx, venta.clienteId, -m.puntos, detalle, id)
    }
    if (venta.clienteId && (await puntosDe(db, venta.clienteId)) < 0) throw new ErrorNegocio('No se puede anular: el cliente ya gastó los puntos que ganó con esta compra. Anulá primero la venta donde los usó.', 422)
    if (receta) await db.filas(`UPDATE receta SET estado = 'anulada' WHERE id = $1`, [receta.id])
    await db.filas(`UPDATE venta SET estado = 'anulada', motivo_anulacion = $2 WHERE id = $1`, [id, motivo])
  })
}

const RESUMEN = `
  SELECT v.id, v.numero, v.creado, c.nombre AS cliente, u.nombre AS vendedor, v.total, v.cobertura, v.a_cargo, v.estado,
         o.nombre || ' ' || p.nombre AS plan, s.nombre AS sucursal
  FROM venta v JOIN usuario u ON u.id = v.usuario_id JOIN turno t ON t.id = v.turno_id JOIN caja k ON k.id = t.caja_id JOIN sucursal s ON s.id = k.sucursal_id
  LEFT JOIN cliente c ON c.id = v.cliente_id
  LEFT JOIN receta r ON r.venta_id = v.id LEFT JOIN plan p ON p.id = r.plan_id LEFT JOIN obra_social o ON o.id = p.obra_social_id`

export const listarVentas = (ctx: Contexto, clienteId: number | null = null) => ctx.db.filas<VentaResumen>(
  `${RESUMEN} WHERE v.cliente_id = $1 OR ($1::int IS NULL AND s.id = $2) ORDER BY v.id DESC LIMIT 100`, [clienteId, ctx.usuario.sucursalId])

export async function verVenta(ctx: Contexto, id: number): Promise<VentaDetalle> {
  const { db } = ctx
  const venta = encontrado(await una<VentaResumen>(db, `${RESUMEN} WHERE v.id = $1`, [id]), 'la venta')
  const extra = (await una<{ caeSimulado: string; motivoAnulacion: string; descuento: number }>(db, 'SELECT cae_simulado, descuento, motivo_anulacion FROM venta WHERE id = $1', [id]))!
  const items = await db.filas<VentaDetalle['items'][number]>(
    `SELECT i.producto_id, p.nombre, i.cantidad, i.precio, i.descuento, x.nombre AS promocion, i.cobertura_pct, i.cobertura,
            (SELECT string_agg(DISTINCT l.numero, ', ') FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id
             WHERE m.venta_id = i.venta_id AND l.producto_id = i.producto_id) AS lotes
     FROM venta_item i JOIN producto p ON p.id = i.producto_id LEFT JOIN promocion x ON x.id = i.promocion_id WHERE i.venta_id = $1 ORDER BY i.id`, [id])
  const pagos = await db.filas<VentaDetalle['pagos'][number]>('SELECT medio, importe FROM venta_pago WHERE venta_id = $1', [id])
  const receta = await una<NonNullable<VentaDetalle['receta']>>(db,
    'SELECT cuir, medico, matricula, fecha, retira_nombre, retira_dni, autorizacion, estado FROM receta WHERE venta_id = $1', [id])
  return { ...venta, ...extra, items, pagos, receta: receta ?? null }
}
