/** Lo que pasa cuando la gente se cruza, se equivoca o usa la aplicación de una forma rara. */
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { fechaArgentina } from '../src/compartido/fechas.ts'
import { cargarEjemplo } from '../src/servidor/datos/ejemplo.ts'
import type { Db } from '../src/servidor/db.ts'
import { baseDePrueba, ingresar, type Cliente } from './base.ts'
import { controlar } from './controles.ts'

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
beforeEach(() => { vi.restoreAllMocks() })
afterAll(async () => {
  try { expect(await controlar(db, hoy)).toEqual([]) } finally { await db.cerrar() }
})

const uno = async (sql: string, valores: unknown[] = []) => (await db.filas(sql, valores))[0]!
const buscar = async (nombre: string) => (await titular('GET', `/productos?q=${encodeURIComponent(nombre)}`)).datos[0]
const venta = (items: { productoId: number; cantidad: number }[], cambios = {}): any => ({ clave: crypto.randomUUID(), items, encargoId: null, clienteId: null, planId: null, receta: null, pagos: [], ...cambios })
/** Vende pagando justo lo que pide el servidor. */
const vender = async (api: Cliente, items: { productoId: number; cantidad: number }[], medio: string, cambios = {}) => {
  const cuerpo = venta(items, cambios)
  const c = (await api('POST', '/cotizar', cuerpo)).datos
  return api('POST', '/ventas', { ...cuerpo, pagos: [{ medio, importe: c.aCargo }] })
}

describe('todos a la vez', () => {
  test('el mismo cliente, comprando y pagando en dos cajas, no traba la base', async () => {
    const quejas = vi.spyOn(console, 'error').mockImplementation(() => {})
    await db.filas('UPDATE cliente SET limite_credito = 100000000 WHERE id = 1')
    const libres = await db.filas<{ id: number }>(`SELECT p.id FROM producto p JOIN existencia e ON e.producto_id = p.id WHERE p.condicion = 'libre' AND e.sucursal_id = 1 AND NOT e.apartado AND e.vencimiento > now() GROUP BY 1 HAVING sum(e.cantidad) > 8 ORDER BY 1 LIMIT 4`)
    for (let v = 0; v < 6; v++) {
      const r = await Promise.all([
        vender(titular, [{ productoId: libres[0]!.id, cantidad: 1 }], 'cuenta', { clienteId: 1 }), vender(caja, [{ productoId: libres[1]!.id, cantidad: 1 }], 'debito', { clienteId: 1 }),
        vender(titular, [{ productoId: libres[2]!.id, cantidad: 1 }], 'debito', { clienteId: 1 }), caja('POST', '/clientes/1/pagos', { importe: 100, medio: 'debito' }),
      ])
      expect(r.map((x) => x.estado)).not.toContain(500)
    }
    expect(quejas).not.toHaveBeenCalled()
  })
  test('anotar encargos y pedidos mientras se vende lo mismo en otro orden', async () => {
    const quejas = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ids = (await db.filas<{ id: number }>(`SELECT id FROM producto WHERE condicion = 'libre' ORDER BY id LIMIT 6`)).map((p) => p.id)
    const items = ids.map((productoId) => ({ productoId, cantidad: 1 }))
    for (let v = 0; v < 6; v++) {
      const r = await Promise.all([
        vender(titular, items, 'debito'), vender(caja, items, 'debito'),
        farmaceutico('POST', '/encargos', { clienteId: 1, nombre: 'Cruce', canal: 'telefono', minutos: 60, items: [...items].reverse() }),
        farmaceutico('POST', '/transferencias', { origenId: 2, items: [...items].reverse() }), farmaceutico('POST', '/proveedores/3/pedido-sugerido'),
      ])
      expect(r.map((x) => x.estado)).not.toContain(500)
    }
    expect(quejas).not.toHaveBeenCalled()
  })
  test('tocar diez veces «Cerrar turno» o «Anular» lo hace una sola vez', async () => {
    const p = await buscar('Alcohol')
    const { datos } = await vender(titular, [{ productoId: p.id, cantidad: 1 }], 'efectivo')
    const r = await Promise.all(Array.from({ length: 10 }, () => titular('POST', `/ventas/${datos.id}/anular`, { motivo: 'x' })))
    expect(r.filter((x) => x.estado === 200)).toHaveLength(1)
    expect((await uno(`SELECT count(*)::int AS n FROM movimiento_stock WHERE venta_id = $1`, [datos.id])).n).toBe(2)
  })
})

describe('dos sucursales', () => {
  test('con la caja abierta en una sucursal no se vende el stock de la otra', async () => {
    const celular = await ingresar(db, 'farmaceutico')
    expect((await celular('POST', '/sucursal', { sucursalId: 2 })).estado).toBe(200)
    await db.filas(`UPDATE turno SET cerrado = now(), contado = 0, esperado = 0 WHERE false`)
    await db.filas(`INSERT INTO caja (nombre, sucursal_id) VALUES ('Caja de más', 1)`)
    const { id } = await uno(`SELECT id FROM caja WHERE nombre = 'Caja de más'`)
    expect((await farmaceutico('POST', '/turnos', { cajaId: id, fondo: 0 })).estado).toBe(201)
    const p = await buscar('Alcohol')
    const r = await vender(celular, [{ productoId: p.id, cantidad: 1 }], 'debito')
    expect(r.estado).toBe(409)
    expect(r.datos.mensaje).toContain('otra sucursal')
    expect((await vender(farmaceutico, [{ productoId: p.id, cantidad: 1 }], 'debito')).estado).toBe(201)
  })
})

describe('lo que ya está reservado', () => {
  test('no se puede sacar del estante sin avisar', async () => {
    const p = await buscar('Suero')
    const e = (await caja('POST', '/encargos', { clienteId: null, nombre: 'Reserva', canal: 'telefono', minutos: 30, items: [{ productoId: p.id, cantidad: p.disponible }] })).datos
    expect((await caja('POST', `/encargos/${e.id}/preparar`)).estado).toBe(200)
    const [lote] = (await titular('GET', `/productos/${p.id}`)).datos.lotes.filter((l: any) => !l.apartado && l.vencimiento >= hoy)
    const r = await farmaceutico('POST', `/lotes/${lote.id}/apartar`, { apartado: true })
    expect(r.estado).toBe(422)
    expect(r.datos.mensaje).toContain('reservad')
    expect((await farmaceutico('POST', '/conteos', { motivo: 'Falta uno', lotes: [{ loteId: lote.id, contado: lote.cantidad - 1 }] })).estado).toBe(422)
    await caja('POST', `/encargos/${e.id}/cancelar`)
    expect((await farmaceutico('POST', '/conteos', { motivo: 'Falta uno', lotes: [{ loteId: lote.id, contado: lote.cantidad - 1 }] })).estado).toBe(200)
  })
  test('un encargo se entrega completo', async () => {
    const p = await buscar('Repelente')
    const otro = await buscar('Alcohol')
    const e = (await caja('POST', '/encargos', { clienteId: null, nombre: 'Completo', canal: 'telefono', minutos: 30, items: [{ productoId: p.id, cantidad: 1 }] })).datos
    await caja('POST', `/encargos/${e.id}/preparar`)
    await caja('POST', `/encargos/${e.id}/controlar`, { codigo: p.codigoBarras })
    const mal = await vender(titular, [{ productoId: otro.id, cantidad: 1 }], 'debito', { encargoId: e.id })
    expect(mal.estado).toBe(422)
    expect(mal.datos.mensaje).toContain('Repelente')
    expect((await vender(titular, [{ productoId: p.id, cantidad: 1 }, { productoId: otro.id, cantidad: 1 }], 'debito', { encargoId: e.id })).estado).toBe(201)
  })
})

describe('puntos y cuenta', () => {
  test('anular la compra que dio puntos ya gastados no deja al cliente en negativo', async () => {
    const p = await buscar('Protector')
    const { id } = (await titular('POST', '/clientes', { nombre: 'Socia de prueba', dni: '33111222', limiteCredito: 0, club: true, afiliaciones: [] })).datos
    const primera = (await vender(titular, [{ productoId: p.id, cantidad: 1 }], 'debito', { clienteId: id })).datos
    const puntos = (await titular('GET', `/clientes/${id}`)).datos.puntos
    expect(puntos).toBeGreaterThan(0)
    const cuerpo = venta([{ productoId: p.id, cantidad: 1 }], { clienteId: id })
    const { aCargo } = (await titular('POST', '/cotizar', cuerpo)).datos
    expect((await titular('POST', '/ventas', { ...cuerpo, pagos: [{ medio: 'puntos', importe: puntos * 100 }, { medio: 'debito', importe: aCargo - puntos * 100 }] })).estado).toBe(201)
    expect((await titular('POST', `/ventas/${primera.id}/anular`, { motivo: 'x' })).datos.mensaje).toContain('puntos')
    expect((await titular('GET', `/clientes/${id}`)).datos.puntos).toBe(0)
  })
})

describe('datos rotos', () => {
  const RAROS = [null, undefined, '', ' ', -1, 0, 1.5, 1e15, NaN, 'x'.repeat(5000), "'; DROP TABLE venta; --", '<script>alert(1)</script>', [], {}, true, '2026-02-31', '\u0000']
  const RUTAS: [string, any][] = [
    ['/ventas', () => venta([{ productoId: 1, cantidad: 1 }], { pagos: [{ medio: 'efectivo', importe: 1 }] })], ['/cotizar', () => venta([{ productoId: 1, cantidad: 1 }])],
    ['/clientes', () => ({ nombre: 'Raro', dni: '35111222', telefono: '', limiteCredito: 0, afiliaciones: [] })], ['/encargos', () => ({ clienteId: null, nombre: 'Raro', canal: 'telefono', minutos: 30, items: [{ productoId: 1, cantidad: 1 }] })],
    ['/transferencias', () => ({ origenId: 2, items: [{ productoId: 1, cantidad: 1 }] })], ['/tratamientos', () => ({ clienteId: 1, productoId: 1, porDia: 1 })], ['/citas', () => ({ servicioId: 1, clienteId: null, nombre: 'Raro', fecha: '2030-01-02', hora: '10:00' })],
    ['/conteos', () => ({ motivo: 'x', lotes: [{ loteId: 999999, contado: 1 }] })], ['/devoluciones', () => ({ proveedorId: 1, lotes: [1] })], ['/faltantes', () => ({ productoId: 1, cantidad: 1 })],
    ['/clientes/1/pagos', () => ({ importe: 1, medio: 'efectivo' })], ['/turnos/movimientos', () => ({ tipo: 'ingreso', importe: 1, detalle: 'x' })], ['/turnos/cerrar', () => ({ billetes: {}, monedas: 0, motivo: '' })],
    ['/precios/simular', () => ({ laboratorioId: 1, porcentaje: 1, redondeo: 1 })], ['/proveedores', () => ({ nombre: 'Raro', cuit: '30-12345678-9', telefono: '', diasEntrega: 1, diasDevolucion: 1 })],
    ['/productos', () => ({ codigoBarras: '12345678', nombre: 'Raro', droga: 'x', unidades: 1, laboratorioId: 1, proveedorId: 1, condicion: 'libre', cronico: false, precio: 100, costo: 1, reserva: 0, objetivo: 1 })],
    ['/promociones', () => ({ nombre: 'Rara', tipo: 'porcentaje', valor: 1, productoId: 1, laboratorioId: null, desde: '2030-01-01', hasta: '2030-01-02', soloClub: false })], ['/presentaciones', () => ({ planId: 1, recetas: [999999] })],
    ['/laboratorios', () => ({ nombre: 'Raro' })], ['/cajas', () => ({ nombre: 'Rara' })], ['/sucursales', () => ({ nombre: 'Rara', direccion: '' })], ['/servicios', () => ({ nombre: 'Raro', minutos: 10, precio: 1 })],
    ['/equipo', () => ({ nombre: 'Raro', usuario: 'raro', rol: 'cajero', sucursalId: 999999, clave: 'una clave larga' })], ['/mi-clave', () => ({ actual: 'x', clave: 'una clave larga' })],
    ['/planes', () => ({ obraSocial: 'Rara', nombre: 'Raro', cobertura: 1, coberturaCronica: 1, diasValidez: 1, maxProductos: 1, maxEnvases: 1, diasPresentar: 1, pideToken: false })],
  ]
  test('ningún dato raro hace fallar al servidor', async () => {
    const fallas: string[] = []
    vi.spyOn(console, 'error').mockImplementation((e) => { fallas.push(String(e?.message ?? e)) })
    for (const [ruta, base] of RUTAS) for (const campo of Object.keys(base())) for (const raro of RAROS) {
      const r = await titular('POST', ruta, { ...base(), [campo]: raro })
      if (r.estado >= 500) fallas.push(`${ruta} con ${campo} = ${JSON.stringify(raro)?.slice(0, 30)}`)
    }
    for (const ruta of ['/productos/', '/clientes/', '/ventas/', '/turnos/', '/encargos/', '/pedidos/', '/proveedores/', '/presentaciones/', '/planes/x/', '/libros/', '/agenda?fecha=', '/reportes?dias=', '/buscar?q=', '/productos?q=', '/clientes?q=']) {
      for (const raro of ['0', '-1', '99999999', '9'.repeat(30), 'x', '%00', "%27%3B--", '%25%5F', '1.5']) {
        const r = await titular('GET', ruta + raro)
        if (r.estado >= 500) fallas.push(`GET ${ruta}${raro}`)
      }
    }
    expect([...new Set(fallas)]).toEqual([])
  }, 60_000)
})
