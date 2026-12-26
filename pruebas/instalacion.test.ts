/** De una base vacía a la primera venta, sin ningún dato de ejemplo. */
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { fechaArgentina, sumarDias } from '../src/compartido/fechas.ts'
import { crearApp } from '../src/servidor/app.ts'
import { cargarEjemplo } from '../src/servidor/datos/ejemplo.ts'
import type { Db } from '../src/servidor/db.ts'
import { baseDePrueba, type Cliente } from './base.ts'

const CODIGO = 'codigo-de-prueba'
const CLAVE = 'una clave larga'
let db: Db

/** Todos usan el mismo servidor, cada uno con su sesión. */
function servidor(opciones: { instalacion?: string; ejemplo?: boolean }) {
  const tokens = new Map<string, string>()
  const app = crearApp({
    db, ...opciones,
    sesion: { leer: (c) => tokens.get(c.req.header('x-quien')!), guardar: (c, t) => { tokens.set(c.req.header('x-quien')!, t) }, borrar: (c) => { tokens.delete(c.req.header('x-quien')!) } },
  })
  return (quien: string): Cliente => async (metodo, ruta, cuerpo) => {
    const r = await app.request(`/api${ruta}`, {
      method: metodo, headers: { 'content-type': 'application/json', 'x-quien': quien },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    })
    return { estado: r.status, datos: await r.json() }
  }
}
const bien = async (r: ReturnType<Cliente>) => {
  const { estado, datos } = await r
  expect(datos.mensaje ?? '').toBe('')
  expect(estado).toBeLessThan(300)
  return datos
}

beforeAll(async () => { db = await baseDePrueba() })
afterAll(() => db.cerrar())

describe('una farmacia nueva', () => {
  let como: (quien: string) => Cliente
  let titular: Cliente
  const datos = { codigo: CODIGO, sucursal: 'Farmacia San Martín', nombre: 'Ana Titular', usuario: 'ana', clave: CLAVE }

  test('sin el código no se puede crear', async () => {
    como = servidor({ instalacion: CODIGO })
    titular = como('ana')
    expect((await titular('GET', '/salud')).datos).toEqual({ ok: true, ejemplo: false, instalar: true, accesos: [] })
    expect((await titular('POST', '/instalar', { ...datos, codigo: 'otro' })).estado).toBe(403)
    expect((await titular('POST', '/instalar', { ...datos, clave: 'corta' })).datos.mensaje).toContain('10 caracteres')
    expect((await servidor({})('ana')('POST', '/instalar', datos)).estado).toBe(403)
    expect(await db.filas('SELECT 1 FROM usuario')).toHaveLength(0)
  })

  test('se crea una sola vez, aunque lo pidan dos a la vez, y quien la crea ya queda adentro', async () => {
    const respuestas = await Promise.all([titular('POST', '/instalar', datos), como('otro')('POST', '/instalar', { ...datos, usuario: 'otro' })])
    expect(respuestas.map((r) => r.estado).sort()).toEqual([201, 409])
    const adentro = respuestas[0]!.estado === 201 ? 'ana' : 'otro'
    titular = como(adentro)
    expect(await bien(titular('GET', '/yo'))).toMatchObject({ rol: 'titular', sucursal: 'Farmacia San Martín' })
    expect((await titular('GET', '/salud')).datos.instalar).toBe(false)
    expect(await bien(titular('GET', '/inicio'))).toMatchObject({ ventasHoy: 0 })
  })

  test('se cargan las listas, y lo repetido se explica', async () => {
    const laboratorio = await bien(titular('POST', '/laboratorios', { nombre: 'Laboratorio Uno' }))
    expect((await titular('POST', '/laboratorios', { nombre: 'Laboratorio Uno' })).datos.mensaje).toContain('ya está cargado')
    await bien(titular('POST', '/cajas', { nombre: 'Caja 2' }))
    expect(await bien(titular('GET', '/cajas'))).toHaveLength(2)
    await bien(titular('POST', '/servicios', { nombre: 'Presión', minutos: 10, precio: 200_000 }))
    const reglas = { cobertura: 40, coberturaCronica: 70, diasValidez: 30, maxProductos: 2, maxEnvases: 2, diasPresentar: 30, pideToken: false }
    await bien(titular('POST', '/planes', { obraSocial: 'Obra Uno', nombre: 'A', ...reglas }))
    await bien(titular('POST', '/planes', { obraSocial: 'Obra Uno', nombre: 'B', ...reglas }))
    expect((await titular('POST', '/planes', { obraSocial: 'Obra Uno', nombre: 'B', ...reglas })).datos.mensaje).toContain('ya tiene un plan')
    expect(await bien(titular('GET', '/planes'))).toHaveLength(2)

    const proveedor = await bien(titular('POST', '/proveedores', { nombre: 'Droguería', cuit: '30-12345678-9', telefono: '', diasEntrega: 1, diasDevolucion: 30 }))
    await bien(titular('POST', '/productos', {
      codigoBarras: '12345678', nombre: 'Alcohol', droga: 'Etanol', unidades: 1, laboratorioId: laboratorio.id, proveedorId: proveedor.id,
      condicion: 'libre', cronico: false, precio: 100_000, costo: 50_000, reserva: 3, objetivo: 10,
    }))
  })

  test('compra, vende y cierra la caja', async () => {
    const [proveedor] = await bien(titular('GET', '/proveedores'))
    const [producto] = await bien(titular('GET', '/productos?q=alcohol'))
    const pedido = await bien(titular('POST', `/proveedores/${proveedor.id}/pedido-sugerido`))
    await bien(titular('POST', `/pedidos/${pedido.id}/enviar`))
    await bien(titular('POST', `/pedidos/${pedido.id}/recibir`, {
      comprobante: 'R-1', items: [{ productoId: producto.id, cantidad: 10, costo: 50_000, lote: 'A1', vencimiento: sumarDias(fechaArgentina(new Date()), 400).slice(0, 7) }],
    }))
    const [caja] = await bien(titular('GET', '/cajas'))
    await bien(titular('POST', '/turnos', { cajaId: caja.id, fondo: 0 }))
    await bien(titular('POST', '/ventas', {
      clave: crypto.randomUUID(), items: [{ productoId: producto.id, cantidad: 2 }], clienteId: null, planId: null, receta: null, pagos: [{ medio: 'efectivo', importe: 200_000 }],
    }))
    expect((await bien(titular('GET', '/productos?q=alcohol')))[0].disponible).toBe(8)
    await bien(titular('POST', '/turnos/cerrar', { billetes: { 1000: 2 }, monedas: 0, motivo: '' }))
  })

  test('el titular maneja al equipo', async () => {
    const yo = await bien(titular('GET', '/yo'))
    const nuevo = { nombre: 'Beto Caja', usuario: 'Beto', rol: 'cajero', sucursalId: 1, clave: CLAVE }
    const { id } = await bien(titular('POST', '/equipo', nuevo))
    expect((await titular('POST', '/equipo', nuevo)).datos.mensaje).toContain('«beto»')
    const beto = como('beto')
    await bien(beto('POST', '/ingresar', { usuario: 'beto', clave: CLAVE }))
    for (const [metodo, ruta] of [['GET', '/equipo'], ['POST', '/equipo'], ['PUT', `/equipo/${id}`], ['POST', `/equipo/${yo.id}/clave`], ['POST', '/laboratorios'], ['POST', '/cajas'], ['POST', '/sucursales'], ['POST', '/servicios'], ['POST', '/planes']] as const) {
      expect((await beto(metodo, ruta, {})).estado, ruta).toBe(403)
    }
    // Ni la clave ni su huella salen del servidor.
    expect(JSON.stringify(await bien(titular('GET', '/equipo')))).not.toContain('600000')

    // Con la caja abierta no se le quita el acceso; después sí, y queda afuera en el momento.
    const cambios = { nombre: 'Beto Caja', rol: 'cajero', sucursalId: 1, activo: false }
    await bien(beto('POST', '/turnos', { cajaId: 1, fondo: 0 }))
    expect((await titular('PUT', `/equipo/${id}`, cambios)).datos.mensaje).toContain('caja abierta')
    await bien(beto('POST', '/turnos/cerrar', { billetes: {}, monedas: 0, motivo: '' }))
    await bien(titular('PUT', `/equipo/${id}`, cambios))
    expect((await beto('GET', '/yo')).estado).toBe(401)
    expect((await beto('POST', '/ingresar', { usuario: 'beto', clave: CLAVE })).estado).toBe(401)

    // Siempre queda un titular.
    expect((await titular('PUT', `/equipo/${yo.id}`, { nombre: yo.nombre, rol: 'cajero', sucursalId: 1, activo: true })).estado).toBe(409)
    expect((await titular('PUT', `/equipo/${yo.id}`, { nombre: yo.nombre, rol: 'titular', sucursalId: 1, activo: false })).estado).toBe(409)
  })

  test('dos titulares que se quitan el permiso a la vez no dejan la farmacia sin ninguno', async () => {
    const yo = await bien(titular('GET', '/yo'))
    const { id } = await bien(titular('POST', '/equipo', { nombre: 'Caro', usuario: 'caro', rol: 'titular', sucursalId: 1, clave: CLAVE }))
    const caro = como('caro')
    await bien(caro('POST', '/ingresar', { usuario: 'caro', clave: CLAVE }))
    const quitar = (nombre: string) => ({ nombre, rol: 'cajero', sucursalId: 1, activo: true })
    const r = await Promise.all([titular('PUT', `/equipo/${id}`, quitar('Caro')), caro('PUT', `/equipo/${yo.id}`, quitar(yo.nombre))])
    expect(r.map((x) => x.estado).sort()).toEqual([200, 403])
    expect(await db.filas(`SELECT 1 FROM usuario WHERE rol = 'titular' AND activo`)).toHaveLength(1)
    if (r[1]!.estado === 200) titular = caro
  })

  test('cambiar la clave cierra las otras sesiones', async () => {
    const { usuario } = await bien(titular('GET', '/yo'))
    const otroDispositivo = como('celular')
    await bien(otroDispositivo('POST', '/ingresar', { usuario, clave: CLAVE }))
    expect((await titular('POST', '/mi-clave', { actual: 'no es', clave: 'otra clave larga' })).estado).toBe(422)
    await bien(titular('POST', '/mi-clave', { actual: CLAVE, clave: 'otra clave larga' }))
    expect((await titular('GET', '/yo')).estado).toBe(200)
    expect((await otroDispositivo('GET', '/yo')).estado).toBe(401)
    expect((await otroDispositivo('POST', '/ingresar', { usuario, clave: CLAVE })).estado).toBe(401)
    await bien(otroDispositivo('POST', '/ingresar', { usuario, clave: 'otra clave larga' }))
  })
})

describe('la demo pública', () => {
  // Inventar un mes de ventas tarda: va acá, que tiene más tiempo que una prueba.
  beforeAll(async () => {
    await db.ejecutar('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
    await db.cerrar()
    db = await baseDePrueba()
    await cargarEjemplo(db)
  }, 120_000)

  test('nadie puede dejar afuera a los usuarios de prueba', async () => {
    const visita = servidor({ ejemplo: true })('visita')
    await bien(visita('POST', '/ingresar', { usuario: 'titular', clave: 'farmacia' }))
    const equipo = await bien(visita('GET', '/equipo'))
    const caja = equipo.find((m: any) => m.usuario === 'caja')
    expect((await visita('PUT', `/equipo/${caja.id}`, { nombre: 'x', rol: 'cajero', sucursalId: 1, activo: false })).estado).toBe(403)
    expect((await visita('POST', `/equipo/${caja.id}/clave`, { clave: CLAVE })).estado).toBe(403)
    expect((await visita('POST', '/mi-clave', { actual: 'farmacia', clave: CLAVE })).estado).toBe(403)
  })
})
