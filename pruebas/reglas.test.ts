import { describe, expect, test } from 'vitest'
import { leerPesos, pesos } from '../src/compartido/dinero.ts'
import { diasEntre, fechaArgentina, finDeMes, sumarDias } from '../src/compartido/fechas.ts'
import {
  calcularRenglon, cantidadSugerida, diasQueDura, precioConAumento, problemasDeReceta, puntoDePedido, repartirEnLotes, sumarBilletes, type ReglasPlan,
} from '../src/compartido/reglas.ts'

const plan: ReglasPlan = { cobertura: 40, coberturaCronica: 70, diasValidez: 30, maxProductos: 2, maxEnvases: 2 }

describe('dinero', () => {
  test.each([['1.250,50', 125050], ['1250.5', 125050], ['1.250', 125000], ['$ 900', 90000], ['0,1', 10], ['', null], ['12,345', null], ['-5', null], ['abc', null]])(
    'lee "%s"', (texto, esperado) => expect(leerPesos(texto)).toBe(esperado))
  test('muestra pesos, sin que el signo quede solo al final del renglón', () => expect(pesos(125050)).toBe('$\u00a01.250,50'))
})

describe('fechas', () => {
  test('el día es el de Argentina, no el de Greenwich', () => expect(fechaArgentina(new Date('2026-12-23T01:30:00Z'))).toBe('2026-12-22'))
  test('el vencimiento vale hasta fin de mes', () => {
    expect(finDeMes('2027-02')).toBe('2027-02-28')
    expect(finDeMes('2028-02')).toBe('2028-02-29')
    expect(finDeMes('2026-12')).toBe('2026-12-31')
  })
  test('suma y resta días entre años', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(diasEntre('2026-12-20', '2027-01-04')).toBe(15)
  })
})

describe('cobertura', () => {
  const base = { condicion: 'receta', cronico: false, cantidad: 2, precio: 10_01 } as const
  test('general', () => expect(calcularRenglon(base, plan)).toMatchObject({ subtotal: 2002, descuento: 0, coberturaPct: 40, cobertura: 801, aCargo: 1201 }))
  test('crónico', () => expect(calcularRenglon({ ...base, cronico: true }, plan).coberturaPct).toBe(70))
  test('la venta libre no se cubre', () => expect(calcularRenglon({ ...base, condicion: 'libre' }, plan).cobertura).toBe(0))
  test('sin plan se paga todo', () => expect(calcularRenglon(base, null).aCargo).toBe(2002))
})

describe('promociones', () => {
  const libre = { condicion: 'libre', cronico: false, cantidad: 3, precio: 1000 } as const
  const veinte = { id: 1, nombre: '20 %', tipo: 'porcentaje', valor: 20 } as const
  const segunda = { id: 2, nombre: '2x1', tipo: 'segunda_unidad', valor: 100 } as const
  test('gana la que más descuenta y no se acumulan', () => {
    expect(calcularRenglon(libre, null, [veinte, segunda])).toMatchObject({ descuento: 1000, promocion: '2x1', aCargo: 2000 })
    expect(calcularRenglon({ ...libre, cantidad: 1 }, null, [veinte, segunda])).toMatchObject({ descuento: 200, promocion: '20 %' })
  })
  test('los medicamentos con receta no llevan promoción', () =>
    expect(calcularRenglon({ ...libre, condicion: 'receta' }, null, [veinte]).descuento).toBe(0))
})

test('un envase de 30 a 2 por día dura 15 días', () => expect(diasQueDura(30, 2)).toBe(15))

describe('receta', () => {
  const r = (cantidad = 1) => ({ condicion: 'receta' as const, cantidad })
  const hoy = '2026-12-23'
  test('vale el día 30 y vence el 31', () => {
    expect(problemasDeReceta([r()], { fecha: '2026-11-23' }, plan, hoy)).toEqual([])
    expect(problemasDeReceta([r()], { fecha: '2026-11-22' }, plan, hoy)[0]).toContain('venció')
  })
  test('no acepta fecha futura', () => expect(problemasDeReceta([r()], { fecha: '2026-12-24' }, plan, hoy)[0]).toContain('futura'))
  test('límites del plan', () => {
    expect(problemasDeReceta([r(), r(), r()], { fecha: hoy }, plan, hoy)[0]).toContain('hasta 2 productos')
    expect(problemasDeReceta([r(3)], { fecha: hoy }, plan, hoy)[0]).toContain('2 envases')
  })
  test('sin receta no se vende lo que la exige', () => expect(problemasDeReceta([r()], null, null, hoy)).toHaveLength(1))
  test('la venta libre no pide nada', () => expect(problemasDeReceta([{ condicion: 'libre', cantidad: 9 }], null, null, hoy)).toEqual([]))
})

describe('stock', () => {
  const lotes = [
    { id: 1, vencimiento: '2027-06-30', cantidad: 5, apartado: false },
    { id: 2, vencimiento: '2027-01-31', cantidad: 3, apartado: false },
    { id: 3, vencimiento: '2026-11-30', cantidad: 9, apartado: false },
    { id: 4, vencimiento: '2026-12-31', cantidad: 9, apartado: true },
  ]
  test('sale primero el que vence antes, sin vencidos ni apartados', () =>
    expect(repartirEnLotes(lotes, 4, '2026-12-23')).toEqual([{ loteId: 2, cantidad: 3 }, { loteId: 1, cantidad: 1 }]))
  test('si no alcanza, no reparte nada', () => expect(repartirEnLotes(lotes, 9, '2026-12-23')).toBeNull())

  const base = { vendidoEnPeriodo: 120, diasPeriodo: 30, diasEntrega: 1, reserva: 8, objetivo: 40 }
  test('punto de pedido', () => expect(puntoDePedido(base)).toBe(12))
  test('descuenta lo que está en camino', () => {
    expect(cantidadSugerida({ ...base, disponible: 5, enCamino: 6 })).toBe(29)
    expect(cantidadSugerida({ ...base, disponible: 10, enCamino: 6 })).toBe(0)
    expect(cantidadSugerida({ ...base, disponible: 12, enCamino: 0 })).toBe(28)
  })
})

test('billetes y monedas', () => expect(sumarBilletes({ 20000: 2, 500: 1 }, 5000)).toBe(4_055_000))
test('el aumento redondea hacia arriba', () => expect(precioConAumento(1_000_00, 7.35, 10_00)).toBe(1_080_00))
