// @vitest-environment jsdom
import { screen, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { db, entrar, escribir, ir, persona, tocar } from './persona.tsx'

test('un encargo de punta a punta: anotarlo, reservar, controlar cada envase, entregar y cobrar', async () => {
  await entrar('Titular')
  await ir('Encargos')
  await tocar('Nuevo encargo')
  await escribir('Buscar producto para el encargo', 'suero')
  await tocar(/^Suero oral/)
  await tocar('Uno más de Suero oral en sobres')
  await escribir('A nombre de', 'Prueba Encargo')
  await tocar('Anotar encargo')
  await screen.findByRole('heading', { level: 1, name: /^Encargo [A-Z]\d{3}$/ })
  await tocar('Empezar a preparar')
  // Un envase que no corresponde se rechaza.
  await escribir('Código de barras del envase', '7790000000000')
  await tocar('Controlar')
  expect((await screen.findByRole('alert')).textContent).toContain('no es de este encargo')
  await tocar(/^Simular la lectura/)
  await screen.findByText('1 de 2')
  await tocar(/^Simular la lectura/)
  await tocar('Avisar que está listo')
  expect((await screen.findByLabelText('Mensaje para el cliente') as HTMLTextAreaElement).value).toMatch(/^Hola Prueba, tu encargo/)
  await tocar('Cerrar')
  await tocar('Entregar y cobrar')
  expect(await screen.findByText(/^Estás entregando el encargo/)).toBeTruthy()
  await tocar(/^Cobrar \$/)
  await screen.findByText('Venta registrada.')
  await ir('Encargos')
  // Primero se ve la lista de antes y enseguida se actualiza: hay que esperar el título.
  expect(await screen.findByRole('heading', { name: /^Entregados/ })).toBeTruthy()
  expect(screen.getByRole('link', { name: /Prueba Encargo/ })).toBeTruthy()
})

test('dejar una venta en espera y atender a otro cliente', async () => {
  await entrar('Titular')
  await ir('Nueva venta')
  await escribir('Buscar producto para vender', 'suero')
  await tocar(/^Suero oral/)
  await tocar('Dejar en espera')
  await escribir('Buscar producto para vender', 'protector')
  await tocar(/^Protector solar/)
  await tocar(/^Cobrar \$/)
  await screen.findByText('Venta registrada.')
  await ir('Nueva venta')
  expect(await screen.findByLabelText('Cantidad de Suero oral en sobres')).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Ventas en espera' })).toBeNull()
})

test('la promoción se descuenta sola y el socio del club paga con puntos', async () => {
  const [socio] = await db.filas<{ nombre: string; puntos: number }>(
    'SELECT c.nombre, sum(m.puntos)::int AS puntos FROM cliente c JOIN movimiento_puntos m ON m.cliente_id = c.id WHERE c.club GROUP BY c.id HAVING sum(m.puntos) > 0 ORDER BY 2 DESC LIMIT 1')
  await entrar('Titular')
  await ir('Nueva venta')
  await escribir('Buscar producto para vender', 'protector')
  await tocar(/^Protector solar/)
  expect(await screen.findByText(/^Verano: 20 % en protector solar:/)).toBeTruthy()
  await escribir('Buscar cliente', socio!.nombre)
  await tocar(new RegExp(`^${socio!.nombre}`))
  await tocar(/^Usar \d+ punto/)
  expect(await screen.findByText(/con puntos$/)).toBeTruthy()
  await tocar(/^Cobrar \$/)
  await screen.findByText('Venta registrada.')
  expect(screen.getByText('Puntos del club')).toBeTruthy()
})

test('reservar un horario y atender', async () => {
  await entrar('Titular')
  await ir('Agenda')
  await tocar('Día siguiente')
  await tocar('Día siguiente')
  await screen.findByText('No hay nada reservado para este día.')
  await tocar('Reservar')
  await persona.click(await screen.findByLabelText('10:00'))
  await escribir('A nombre de', 'Visita de prueba')
  await tocar('Reservar a las 10:00')
  await tocar('Atender')
  const dialogo = await screen.findByRole('dialog', { name: 'Atender a Visita de prueba' })
  await persona.click(within(dialogo).getByRole('button', { name: /^(Cobrar|Marcar)/ }))
  expect(await screen.findByText('Atendida')).toBeTruthy()
})

test('avisar por un tratamiento y armar el encargo', async () => {
  await entrar('Titular')
  await ir('Tratamientos')
  await persona.click((await screen.findAllByRole('button', { name: 'Avisar' }))[0]!)
  const mensaje = (await screen.findByLabelText('Mensaje para el cliente') as HTMLTextAreaElement).value
  // El mensaje no puede contar qué toma la persona.
  for (const { nombre } of await db.filas<{ nombre: string }>('SELECT nombre FROM producto WHERE cronico')) expect(mensaje).not.toContain(nombre.split(' ')[0])
  await tocar('Copiar mensaje')
  await tocar('Cerrar')
  expect((await screen.findAllByText(/Avisado el/)).length).toBeGreaterThan(0)
  await persona.click(screen.getAllByRole('button', { name: 'Encargar' })[0]!)
  await screen.findByRole('heading', { level: 1, name: /^Encargo/ })
})

test('traer stock de otra sucursal: una lo pide, la otra lo despacha', async () => {
  await db.filas(`UPDATE turno SET cerrado = now(), contado = fondo, esperado = fondo WHERE cerrado IS NULL AND usuario_id = (SELECT id FROM usuario WHERE usuario = 'farmaceutico')`)
  await entrar('Farmacéutico')
  const [producto] = await db.filas<{ nombre: string }>(`SELECT p.nombre FROM producto p JOIN existencia e ON e.producto_id = p.id WHERE e.sucursal_id = 2 AND NOT e.apartado AND e.vencimiento > now() GROUP BY p.id HAVING sum(e.cantidad) > 5 ORDER BY p.id LIMIT 1`)
  await ir('Stock')
  await escribir('Buscar producto', producto!.nombre)
  await persona.click((await screen.findAllByRole('link', { name: new RegExp(`^${producto!.nombre}`) }))[0]!)
  await tocar('Pedir uno')
  await screen.findByText('Pedido a la otra sucursal')
  await tocar('Sucursal Centro')
  await tocar(/^Norte/)
  expect(await screen.findByText(/sucursal Norte$/)).toBeTruthy()
  await ir('Reponer')
  await persona.click(await screen.findByLabelText('Entre sucursales'))
  await persona.click((await screen.findAllByRole('button', { name: 'Despachar' }))[0]!)
  expect((await screen.findAllByText('La recibe Centro')).length).toBeGreaterThan(0)
})

test('el buscador general encuentra un cliente y lleva a su ficha', async () => {
  await entrar('Titular')
  await persona.keyboard('{Control>}k{/Control}')
  await escribir('Buscar en toda la farmacia', 'Silvia')
  await tocar(/^Silvia Páez/)
  expect(await screen.findByRole('heading', { level: 1, name: 'Silvia Páez' })).toBeTruthy()
})

test('en una pantalla ancha la ficha se ve al lado de la lista, y desde ahí se vende', async () => {
  window.matchMedia = ((consulta: string) => ({ matches: true, media: consulta, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia
  try {
    await entrar('Titular')
    await ir('Stock')
    await persona.click(await screen.findByRole('link', { name: 'Ibuzonda 400' }))
    const panel = screen.getByRole('complementary', { name: 'Producto elegido' })
    expect(await within(panel).findByRole('heading', { name: 'Ibuzonda 400' })).toBeTruthy()
    // La lista sigue a la vista.
    expect(screen.getByRole('heading', { level: 1, name: 'Stock' })).toBeTruthy()
    await persona.click(within(panel).getByRole('button', { name: 'Vender' }))
    expect(await screen.findByLabelText('Cantidad de Ibuzonda 400')).toBeTruthy()
    await tocar('Vaciar venta')
    await ir('Clientes')
    await persona.click(await screen.findByRole('link', { name: 'Silvia Páez' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Silvia Páez' })).toBeTruthy()
    await ir('Encargos')
    expect(await screen.findByRole('complementary', { name: 'Encargo elegido' })).toBeTruthy()
  } finally {
    delete (window as { matchMedia?: unknown }).matchMedia
  }
})
