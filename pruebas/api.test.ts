import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { fechaArgentina, sumarDias } from '../src/compartido/fechas.ts'
import { cargarEjemplo } from '../src/servidor/datos/ejemplo.ts'
import type { Db } from '../src/servidor/db.ts'
import { baseDePrueba, ingresar, type Cliente } from './base.ts'

let db: Db
let titular: Cliente
let farmaceutico: Cliente
let caja: Cliente
const hoy = fechaArgentina(new Date())

beforeAll(async () => {
  db = await baseDePrueba()
  await cargarEjemplo(db)
  titular = await ingresar(db, 'titular')
  farmaceutico = await ingresar(db, 'farmaceutico')
  caja = await ingresar(db, 'caja')
})
afterAll(() => db.cerrar())

const bien = async (r: Promise<{ estado: number; datos: any }>) => {
  const { estado, datos } = await r
  expect(datos.mensaje ?? '').toBe('')
  expect(estado).toBeLessThan(300)
  return datos
}
const buscar = async (nombre: string) => (await bien(titular('GET', `/productos?q=${encodeURIComponent(nombre)}`)))[0]
const uno = async (sql: string, valores: unknown[] = []) => (await db.filas(sql, valores))[0]!
let n = 0
const receta = (cambios = {}) => ({
  cuir: `PRUEBA-${++n}`, fecha: hoy, medico: 'Dra. Prueba', matricula: '1', retiraNombre: 'Ana Prueba', retiraDni: '20000003', token: '123456', ...cambios,
})
const venta = (items: { productoId: number; cantidad: number }[], cambios: Record<string, any> = {}): Record<string, any> => ({
  clave: crypto.randomUUID(), items, encargoId: null, clienteId: null, planId: null, receta: null, pagos: [], ...cambios,
})

describe('datos de ejemplo', () => {
  test('todo cierra', async () => {
    expect((await uno('SELECT count(*)::int AS n FROM existencia WHERE cantidad < 0')).n).toBe(0)
    expect((await uno(`SELECT count(*)::int AS n FROM venta v WHERE a_cargo <> coalesce((SELECT sum(importe) FROM venta_pago WHERE venta_id = v.id), 0)`)).n).toBe(0)
    expect((await uno(`SELECT count(*)::int AS n FROM venta_item i WHERE cantidad <> -(SELECT sum(m.cantidad) FROM movimiento_stock m JOIN lote l ON l.id = m.lote_id
      WHERE m.venta_id = i.venta_id AND l.producto_id = i.producto_id)`)).n).toBe(0)
    const inicio = await bien(titular('GET', '/inicio'))
    for (const clave of ['ventasHoy', 'porReponer', 'porVencer', 'vencidos', 'porCobrarObrasSociales', 'fiado']) expect(inicio[clave], clave).toBeGreaterThan(0)
    expect((await uno('SELECT count(*)::int AS n FROM pedido')).n).toBeGreaterThan(2)
  })
})

describe('venta con obra social', () => {
  test('baja el lote que vence antes, cobra el copago, deja la receta pendiente y escribe el libro', async () => {
    const p = await buscar('Amoxitun')
    const antes = await bien(titular('GET', `/productos/${p.id}`))
    const primero = antes.lotes.find((l: any) => !l.apartado && l.vencimiento >= hoy)
    const cuerpo = venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 3, planId: 1, receta: receta() })
    const cotizacion = await bien(titular('POST', '/cotizar', cuerpo))
    expect(cotizacion).toMatchObject({ problemas: [], total: p.precio, cobertura: p.precio * 0.4, aCargo: p.precio * 0.6 })

    const { id } = await bien(titular('POST', '/ventas', { ...cuerpo, pagos: [{ medio: 'efectivo', importe: cotizacion.aCargo }] }))
    const v = await bien(titular('GET', `/ventas/${id}`))
    expect(v.items[0].lotes).toBe(primero.numero)
    expect(v.receta).toMatchObject({ estado: 'pendiente' })
    expect(v.receta.autorizacion).toMatch(/^SIM-/)
    const despues = await bien(titular('GET', `/productos/${p.id}`))
    expect(despues.disponible).toBe(antes.disponible - 1)
    const libro = await bien(farmaceutico('GET', '/libros/recetario'))
    expect(libro[0]).toMatchObject({ producto: 'Amoxitun 500', sale: 1, cuir: cuerpo.receta.cuir })
    const turno = await bien(titular('GET', '/turnos/actual'))
    expect(turno.movimientos[0]).toMatchObject({ tipo: 'venta', importe: cotizacion.aCargo, ventaId: id })
  })

  test('rechaza lo que después sería un débito', async () => {
    const p = await buscar('Enazonda')
    const intento = async (cambios: any) => (await titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 3, planId: 1, receta: receta(), ...cambios }))).datos.mensaje
    expect(await intento({ receta: null })).toContain('Cargá la receta')
    expect(await intento({ receta: receta({ fecha: sumarDias(hoy, -31) }) })).toContain('venció')
    expect(await intento({ receta: receta({ token: '' }) })).toContain('token')
    expect(await intento({ receta: receta({ token: '000000' }) })).toContain('token vencido')
    expect(await intento({ clienteId: 1 })).toContain('no está afiliado')
    expect(await intento({ clienteId: null })).toContain('Elegí el cliente')
    const usada = await uno(`SELECT cuir FROM receta WHERE estado <> 'anulada' LIMIT 1`)
    expect(await intento({ receta: receta({ cuir: usada.cuir }) })).toContain('ya se usó')
  })
})

describe('caja', () => {
  test('la misma venta enviada dos veces se registra una sola', async () => {
    const p = await buscar('Alcohol')
    const cuerpo = venta([{ productoId: p.id, cantidad: 1 }], { pagos: [{ medio: 'debito', importe: p.precio }] })
    const [a, b] = await Promise.all([titular('POST', '/ventas', cuerpo), titular('POST', '/ventas', cuerpo)])
    expect(a.datos.id).toBe(b.datos.id)
    expect((await buscar('Alcohol')).disponible).toBe(p.disponible - 1)
  })

  test('dos cajas no pueden vender la misma última unidad', async () => {
    const p = await buscar('Loratadina')
    const cuerpo = () => venta([{ productoId: p.id, cantidad: p.disponible }], { pagos: [{ medio: 'debito', importe: p.precio * p.disponible }] })
    const estados = (await Promise.all([titular('POST', '/ventas', cuerpo()), caja('POST', '/ventas', cuerpo())])).map((r) => r.estado).sort()
    expect(estados).toEqual([201, 422])
    expect((await buscar('Loratadina')).disponible).toBe(0)
  })

  test('los pagos tienen que sumar justo y la cuenta tiene límite', async () => {
    const p = await buscar('Repelente')
    const r = await titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], { pagos: [{ medio: 'efectivo', importe: p.precio - 1 }] }))
    expect(r.estado).toBe(422)
    const f = await titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 3, pagos: [{ medio: 'cuenta', importe: p.precio }] }))
    expect(f.datos.mensaje).toContain('límite')
  })

  test('anular devuelve al mismo lote y descuenta de la caja', async () => {
    const p = await buscar('Paracetamol')
    const { id } = await bien(titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 2 }], { pagos: [{ medio: 'efectivo', importe: p.precio * 2 }] })))
    await bien(titular('POST', `/ventas/${id}/anular`, { motivo: 'Se arrepintió' }))
    expect((await buscar('Paracetamol')).disponible).toBe(p.disponible)
    expect((await uno('SELECT sum(importe)::int AS n FROM movimiento_caja WHERE venta_id = $1', [id])).n).toBe(0)
    expect((await titular('POST', `/ventas/${id}/anular`, { motivo: 'Otra vez' })).datos.mensaje).toContain('ya estaba anulada')
  })

  test('el cierre es a ciegas y pide motivo si no coincide', async () => {
    const antes = await bien(caja('GET', '/turnos/actual'))
    expect(antes).toMatchObject({ esperado: null, totales: null })
    const mal = await caja('POST', '/turnos/cerrar', { billetes: { 1000: 1 }, monedas: 0, motivo: '' })
    expect(mal.datos.codigo).toBe('falta_motivo')
    expect(mal.datos.mensaje).not.toMatch(/\d/)
    await bien(caja('POST', '/turnos/cerrar', { billetes: { 1000: 1 }, monedas: 0, motivo: 'Prueba' }))
    const cerrado = await bien(caja('GET', `/turnos/${antes.id}`))
    expect(cerrado.diferencia).toBe(cerrado.contado - cerrado.esperado)
    const p = await buscar('Alcohol')
    expect((await caja('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], { pagos: [{ medio: 'efectivo', importe: p.precio }] }))).datos.codigo).toBe('sin_turno')
    await bien(caja('POST', '/turnos', { cajaId: 1, fondo: 100_000 }))
    expect((await farmaceutico('POST', '/turnos', { cajaId: 1, fondo: 0 })).datos.mensaje).toContain('otra persona')
    expect((await caja('POST', '/turnos/movimientos', { tipo: 'retiro', importe: 100_001, detalle: 'x' })).datos.mensaje).toContain('No hay tanto efectivo')
  })
})

describe('compras', () => {
  test('sugerir, enviar y recibir suma stock y deuda', async () => {
    const [s] = await bien(farmaceutico('GET', '/pedidos/sugerencias'))
    const { id } = await bien(farmaceutico('POST', `/proveedores/${s.proveedorId}/pedido-sugerido`))
    await bien(farmaceutico('POST', `/pedidos/${id}/enviar`))
    expect((await bien(farmaceutico('GET', '/pedidos/sugerencias'))).filter((x: any) => x.proveedorId === s.proveedorId)).toEqual([])
    const antes = await bien(titular('GET', `/productos/${s.productoId}`))
    expect(antes.enCamino).toBeGreaterThanOrEqual(s.sugerido)
    const saldo = (await bien(titular('GET', `/proveedores/${s.proveedorId}`))).saldo
    const linea = { productoId: s.productoId, cantidad: 2, costo: 5000, lote: 'NUEVO', vencimiento: '2030-05' }
    const parcial = await bien(farmaceutico('POST', `/pedidos/${id}/recibir`, { comprobante: 'R1', items: [linea] }))
    expect(parcial).toEqual({ total: 10_000, completo: false })
    const despues = await bien(titular('GET', `/productos/${s.productoId}`))
    expect(despues.disponible).toBe(antes.disponible + 2)
    expect(despues.enCamino).toBe(antes.enCamino - 2)
    expect(despues.lotes.find((l: any) => l.numero === 'NUEVO').vencimiento).toBe('2030-05-31')
    expect((await bien(titular('GET', `/proveedores/${s.proveedorId}`))).saldo).toBe(saldo + 10_000)
    expect((await farmaceutico('POST', `/pedidos/${id}/recibir`, { comprobante: 'R2', items: [{ ...linea, vencimiento: '2020-01' }] })).datos.mensaje).toContain('vencido')
    await bien(farmaceutico('POST', `/pedidos/${id}/cerrar`))
    expect((await bien(titular('GET', `/productos/${s.productoId}`))).enCamino).toBe(0)
  })

  test('un lote se aparta, deja de venderse y se devuelve', async () => {
    // Los lotes vencen a fin de mes: con el aviso normal, algunos días no hay ninguno por vencer sin apartar.
    await db.filas('UPDATE configuracion SET dias_aviso_vencimiento = 150 WHERE id = 1')
    const lote = (await bien(farmaceutico('GET', '/vencimientos'))).find((l: any) => !l.apartado && l.dias >= 0)
    const antes = await bien(titular('GET', `/productos/${lote.productoId}`))
    expect((await farmaceutico('POST', '/devoluciones', { proveedorId: lote.proveedorId, lotes: [lote.id] })).datos.mensaje).toContain('apartá')
    await bien(farmaceutico('POST', `/lotes/${lote.id}/apartar`, { apartado: true }))
    expect((await bien(titular('GET', `/productos/${lote.productoId}`))).disponible).toBe(antes.disponible - lote.cantidad)
    const { credito } = await bien(farmaceutico('POST', '/devoluciones', { proveedorId: lote.proveedorId, lotes: [lote.id] }))
    expect(credito).toBe(lote.costo * lote.cantidad)
  })

  test('el conteo ajusta y el libro de control lo registra', async () => {
    const p = await bien(titular('GET', `/productos/${(await buscar('Morfina')).id}`))
    const lote = p.lotes[0]
    await bien(farmaceutico('POST', '/conteos', { motivo: 'Conteo mensual', lotes: [{ loteId: lote.id, contado: lote.cantidad - 1 }] }))
    const [asiento] = await bien(farmaceutico('GET', '/libros/control'))
    expect(asiento).toMatchObject({ producto: 'Morfina Algarrobo 10', sale: 1, detalle: 'Conteo mensual' })
    const total = await uno('SELECT sum(cantidad)::int AS n FROM existencia WHERE producto_id = $1 AND sucursal_id = 1', [p.id])
    expect(asiento.saldo).toBe(total.n)
  })
})

test('presentar, cobrar con débito y refacturar', async () => {
  const recetas = await bien(farmaceutico('GET', '/planes/3/recetas'))
  const ids = recetas.map((r: any) => r.id)
  const { id } = await bien(farmaceutico('POST', '/presentaciones', { planId: 3, recetas: ids }))
  expect((await farmaceutico('POST', '/presentaciones', { planId: 3, recetas: ids })).estado).toBe(409)
  const { venta } = await uno(`SELECT v.id AS venta FROM receta r JOIN venta v ON v.id = r.venta_id JOIN turno t ON t.id = v.turno_id WHERE r.id = ANY($1::int[]) AND t.caja_id < 3 LIMIT 1`, [ids])
  expect((await farmaceutico('POST', `/ventas/${venta}/anular`, { motivo: 'x' })).datos.codigo).toBe('sin_turno')
  expect((await titular('POST', `/ventas/${venta}/anular`, { motivo: 'x' })).datos.mensaje).toContain('ya se presentó')
  await bien(farmaceutico('POST', `/presentaciones/${id}/cobrar`, { debitos: [{ recetaId: ids[0], motivo: 'Falta firma', refacturable: true }, { recetaId: ids[1], motivo: 'Vencida', refacturable: false }] }))
  const p = await bien(farmaceutico('GET', `/presentaciones/${id}`))
  expect(p.debitado).toBe(recetas[0].cobertura + recetas[1].cobertura)
  const quedan = await bien(farmaceutico('GET', '/planes/3/recetas'))
  expect(quedan.map((r: any) => [r.id, r.estado, r.motivoDebito])).toEqual([[ids[0], 'debitada', 'Falta firma']])
  await bien(farmaceutico('POST', '/presentaciones', { planId: 3, recetas: [ids[0]] }))
  // La presentación vieja conserva su motivo aunque la receta se haya vuelto a presentar.
  expect((await bien(farmaceutico('GET', `/presentaciones/${id}`))).detalle.find((r: any) => r.id === ids[0]).motivoDebito).toBe('Falta firma')
})

test('lista de precios: simula sin guardar y después aplica con historial', async () => {
  const cuerpo = { laboratorioId: 1, porcentaje: 10, redondeo: 10_000 }
  const cambios = await bien(titular('POST', '/precios/simular', cuerpo))
  expect((await uno('SELECT precio FROM producto WHERE id = $1', [cambios[0].productoId])).precio).toBe(cambios[0].anterior)
  await bien(titular('POST', '/precios/aplicar', cuerpo))
  const p = await bien(titular('GET', `/productos/${cambios[0].productoId}`))
  expect(p.precio).toBe(cambios[0].nuevo)
  expect(p.precios[0]).toMatchObject({ anterior: cambios[0].anterior, nuevo: cambios[0].nuevo })
})

describe('cadena', () => {
  test('una transferencia mueve los mismos lotes y no pierde unidades', async () => {
    const norte = await ingresar(db, 'norte')
    const total = async (id: number) => (await uno('SELECT sum(cantidad)::int AS n FROM existencia WHERE producto_id = $1', [id])).n
    const p = await buscar('Alcohol')
    const antesNorte = (await bien(norte('GET', `/productos/${p.id}`))).disponible
    const antes = await total(p.id)
    const { id } = await bien(norte('POST', '/transferencias', { origenId: 1, items: [{ productoId: p.id, cantidad: 2 }] }))
    expect((await norte('POST', `/transferencias/${id}/enviar`)).datos.mensaje).toContain('la otra sucursal')
    await bien(farmaceutico('POST', `/transferencias/${id}/enviar`))
    expect(await total(p.id)).toBe(antes - 2)
    expect((await norte('POST', `/transferencias/${id}/cancelar`)).estado).toBe(409)
    await bien(norte('POST', `/transferencias/${id}/recibir`))
    expect((await norte('POST', `/transferencias/${id}/recibir`)).estado).toBe(409)
    expect(await total(p.id)).toBe(antes)
    expect((await bien(norte('GET', `/productos/${p.id}`))).disponible).toBe(antesNorte + 2)
  })
  test('cada sucursal ve lo suyo, y no se cambia con la caja abierta', async () => {
    expect((await titular('POST', '/sucursal', { sucursalId: 2 })).datos.mensaje).toContain('Cerrá tu turno')
    expect((await caja('POST', '/sucursal', { sucursalId: 2 })).estado).toBe(403)
    const antes = (await bien(farmaceutico('GET', '/ventas')))[0].sucursal
    await bien(farmaceutico('POST', '/sucursal', { sucursalId: 2 }))
    expect(antes).toBe('Centro')
    expect((await bien(farmaceutico('GET', '/yo'))).sucursal).toBe('Norte')
    expect((await bien(farmaceutico('GET', '/ventas')))[0].sucursal).toBe('Norte')
    await bien(farmaceutico('POST', '/sucursal', { sucursalId: 1 }))
  })
  test('el reporte de la cadena suma las sucursales y coincide con las ventas', async () => {
    const r = await bien(titular('GET', '/reportes?dias=30&sucursal=todas'))
    expect(r.porSucursal.reduce((t: number, s: any) => t + s.importe, 0)).toBe(r.importe)
    expect(r.porDia.reduce((t: number, s: any) => t + s.importe, 0)).toBe(r.importe)
    expect(r.margen).toBeGreaterThan(0)
    expect((await caja('GET', '/reportes')).estado).toBe(403)
  })
})

describe('encargos', () => {
  test('se reserva, se controla envase por envase y se entrega con la venta', async () => {
    const p = await buscar('Solución')
    const otro = await buscar('Alcohol')
    const { id } = await bien(caja('POST', '/encargos', { clienteId: null, nombre: 'Ana', canal: 'telefono', minutos: 30, items: [{ productoId: p.id, cantidad: 2 }] }))
    await bien(caja('POST', `/encargos/${id}/preparar`))
    expect((await buscar('Solución')).disponible).toBe(p.disponible - 2)
    expect((await caja('POST', `/encargos/${id}/controlar`, { codigo: otro.codigoBarras })).datos.codigo).toBe('equivocado')
    // Lo reservado no se vende en el mostrador, pero sí al entregar el encargo.
    const todo = venta([{ productoId: p.id, cantidad: p.disponible }])
    expect((await bien(titular('POST', '/cotizar', todo))).problemas).toHaveLength(1)
    const entrega = venta([{ productoId: p.id, cantidad: 2 }], { encargoId: id })
    const { aCargo } = await bien(titular('POST', '/cotizar', entrega))
    entrega.pagos = [{ medio: 'debito', importe: aCargo }]
    expect((await titular('POST', '/ventas', entrega)).datos.mensaje).toContain('todavía no está listo')
    expect(await bien(caja('POST', `/encargos/${id}/controlar`, { codigo: p.codigoBarras }))).toEqual({ listo: false })
    expect(await bien(caja('POST', `/encargos/${id}/controlar`, { codigo: p.codigoBarras }))).toEqual({ listo: true })
    const { id: ventaId } = await bien(titular('POST', '/ventas', entrega))
    expect(await bien(caja('GET', `/encargos/${id}`))).toMatchObject({ estado: 'entregado', ventaId })
    expect((await buscar('Solución')).disponible).toBe(p.disponible - 2)
  })
})

describe('club y promociones', () => {
  test('la promoción del club es solo para socios, suma puntos y se pueden canjear', async () => {
    const p = await buscar('Ibuzonda 400')
    const cotizar = (clienteId: number | null) => bien(titular('POST', '/cotizar', venta([{ productoId: p.id, cantidad: 1 }], { clienteId })))
    expect((await cotizar(null)).descuento).toBe(0)
    const socio = await cotizar(9)
    expect(socio.descuento).toBe(Math.round(p.precio * 0.15))
    expect(socio.puntosQueSuma).toBe(Math.floor((socio.aCargo * 0.05) / 100))
    const saldo = async () => (await bien(titular('GET', '/clientes/9'))).puntos
    const antes = await saldo()
    const { id } = await bien(titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 9, pagos: [{ medio: 'debito', importe: socio.aCargo }] })))
    expect(await saldo()).toBe(antes + socio.puntosQueSuma)
    const canje = Math.min(await saldo(), 50)
    const conPuntos = { clienteId: 9, pagos: [{ medio: 'puntos', importe: canje * 100 }, { medio: 'debito', importe: socio.aCargo - canje * 100 }] }
    await bien(titular('POST', '/ventas', venta([{ productoId: p.id, cantidad: 1 }], conPuntos)))
    expect(await saldo()).toBe(antes + socio.puntosQueSuma - canje)
    const demas = venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 3, pagos: [{ medio: 'puntos', importe: socio.aCargo }] })
    expect((await titular('POST', '/ventas', demas)).estado).toBe(422)
    await bien(titular('POST', `/ventas/${id}/anular`, { motivo: 'x' }))
    expect(await saldo()).toBe(antes - canje)
  })
})

test('tratamientos: calcula cuándo se termina y arma el encargo', async () => {
  const p = await buscar('Omezonda')
  const { id } = await bien(caja('POST', '/tratamientos', { clienteId: 9, productoId: p.id, porDia: 2 }))
  const cuerpo = venta([{ productoId: p.id, cantidad: 1 }], { clienteId: 9, receta: receta(), pagos: [{ medio: 'debito', importe: p.precio }] })
  await bien(titular('POST', '/ventas', cuerpo))
  const t = (await bien(caja('GET', '/tratamientos'))).find((x: any) => x.id === id)
  expect(t).toMatchObject({ dias: 14, hasta: sumarDias(hoy, 14), porDia: 2 })
  const encargo = await bien(caja('POST', `/tratamientos/${id}/encargar`))
  expect(await bien(caja('GET', `/encargos/${encargo.id}`))).toMatchObject({ canal: 'tratamiento', nombre: 'Ramiro Castro', items: [{ productoId: p.id }] })
})

test('agenda: dos citas no se pisan y el servicio entra a la caja', async () => {
  const fecha = sumarDias(hoy, 5)
  const cita = (hora: string) => caja('POST', '/citas', { servicioId: 2, clienteId: null, nombre: 'Ana', fecha, hora })
  const { id } = await bien(cita('10:00'))
  expect((await cita('10:10')).estado).toBe(409)
  await bien(cita('10:15'))
  expect((await caja('POST', '/citas', { servicioId: 2, clienteId: null, nombre: 'Ana', fecha: sumarDias(hoy, -1), hora: '10:00' })).estado).toBe(422)
  await bien(titular('POST', `/citas/${id}/atender`, { medio: 'debito' }))
  expect((await bien(titular('GET', '/turnos/actual'))).movimientos[0]).toMatchObject({ tipo: 'servicio', importe: 600_000 })
  expect((await titular('POST', `/citas/${id}/atender`, { medio: 'debito' })).estado).toBe(404)
})

describe('seguridad', () => {
  test('sin ingresar no se ve nada', async () => {
    const nadie = await ingresar(db, '')
    for (const ruta of ['/inicio', '/productos', '/clientes', '/ventas', '/turnos', '/encargos', '/tratamientos', '/reportes', '/buscar?q=a']) expect((await nadie('GET', ruta)).estado, ruta).toBe(401)
  })
  test('cada rol hace lo suyo', async () => {
    expect((await caja('POST', '/precios/aplicar', { laboratorioId: 1, porcentaje: 1, redondeo: 1 })).estado).toBe(403)
    expect((await caja('GET', '/libros/control')).estado).toBe(403)
    expect((await farmaceutico('PUT', '/configuracion', {})).estado).toBe(403)
    const ajeno = (await bien(titular('GET', '/turnos'))).find((t: any) => t.usuario === 'Martín Sosa')
    expect((await caja('GET', `/turnos/${ajeno.id}`)).estado).toBe(403)
    const cliente = { nombre: 'Nuevo', dni: '30111222', telefono: '', limiteCredito: 100, afiliaciones: [] }
    expect((await caja('POST', '/clientes', cliente)).estado).toBe(403)
    expect((await caja('POST', '/clientes', { ...cliente, limiteCredito: 0 })).estado).toBe(201)
  })
  test('bloquea después de cinco claves malas', async () => {
    const nadie = await ingresar(db, '')
    const intento = () => nadie('POST', '/ingresar', { usuario: 'caja', clave: 'mal' })
    for (let i = 0; i < 5; i++) expect((await intento()).estado).toBe(401)
    expect((await intento()).estado).toBe(429)
  })
  test('los registros no se pueden borrar ni cambiar', async () => {
    for (const tabla of ['movimiento_stock', 'movimiento_caja', 'asiento_libro', 'movimiento_cliente', 'movimiento_proveedor', 'movimiento_puntos']) {
      await expect(db.filas(`DELETE FROM ${tabla}`), tabla).rejects.toThrow(/no se modifican/)
    }
  })
})
