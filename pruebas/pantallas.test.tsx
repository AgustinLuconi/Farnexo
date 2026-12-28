// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { fechaArgentina } from '../src/compartido/fechas.ts'
import { usarTransporte } from '../src/web/api.ts'
import { App, olvidarTodo } from '../src/web/App.tsx'
import { entrar, escribir, ir, persona, tocar } from './persona.tsx'

test('vender con receta y obra social, y ver el comprobante', async () => {
  await entrar('Titular')
  await ir('Nueva venta')
  await escribir('Buscar producto para vender', 'enalapril tunuyán')
  await tocar(/^Enalapril Tunuyán 10/)
  await tocar('Uno más de Enalapril Tunuyán 10')
  await escribir('Buscar cliente', 'Páez')
  await tocar(/^Silvia Páez/)
  await escribir(/^Código de la receta/, 'PANTALLA-1')
  await escribir('Fecha de la receta', fechaArgentina(new Date()))
  await escribir('Médico', 'Dra. Prueba')
  await escribir('Matrícula', '123')
  // Quién retira viene completo con los datos del cliente.
  expect((screen.getByLabelText('DNI de quien retira') as HTMLInputElement).value).toBe('20000003')
  // 2 × 8.700 con 70 % de cobertura para crónicos: paga 5.220.
  const cobrar = await screen.findByRole('button', { name: /^Cobrar \$\s5\.220,00$/ })
  await escribir('Con cuánto paga', '6000')
  expect(await screen.findByText('Vuelto: $ 780,00')).toBeTruthy()
  // Falta el token: el validador lo rechaza y la venta no se pierde.
  await waitFor(() => expect((cobrar as HTMLButtonElement).disabled).toBe(false))
  await persona.click(cobrar)
  expect((await screen.findByRole('alert')).textContent).toContain('token')
  await escribir(/^Token del paciente/, '123456')
  await tocar(/^Cobrar \$\s5\.220,00$/)
  expect(await screen.findByText('Venta registrada.')).toBeTruthy()
  expect(screen.getByText('Por presentar')).toBeTruthy()
  expect(screen.getByText(/Comprobante simulado/)).toBeTruthy()
})

test('la venta en curso sobrevive al cambio de pantalla y avisa si no alcanza el stock', async () => {
  await entrar('Titular')
  await ir('Nueva venta')
  await escribir('Buscar producto para vender', 'suero')
  await tocar(/^Suero oral/)
  await ir('Stock')
  await ir('Nueva venta')
  expect(await screen.findByLabelText('Cantidad de Suero oral en sobres')).toBeTruthy()
  const mas = screen.getByRole('button', { name: 'Uno más de Suero oral en sobres' })
  for (let i = 0; i < 25; i++) await persona.click(mas)
  expect(await screen.findByText(/^De Suero oral en sobres quedan/)).toBeTruthy()
  expect((screen.getByRole('button', { name: /^Cobrar/ }) as HTMLButtonElement).disabled).toBe(true)
  await tocar('Vaciar venta')
  expect(await screen.findByText(/^Buscá un producto/)).toBeTruthy()
})

test('pagar con dos medios', async () => {
  await entrar('Titular')
  await ir('Nueva venta')
  await escribir('Buscar producto para vender', 'protector')
  await tocar(/^Protector solar/)
  await screen.findByRole('button', { name: /^Cobrar \$\s17\.520,00$/ })
  await tocar('Dividir en dos medios')
  await escribir('Parte en débito', '10.000')
  expect(await screen.findByText('Quedan $ 7.520,00 en efectivo')).toBeTruthy()
  await tocar(/^Cobrar \$\s17\.520,00$/)
  await screen.findByText('Venta registrada.')
  expect(screen.getByText('$ 10.000,00')).toBeTruthy()
  expect(screen.getByText('$ 7.520,00')).toBeTruthy()
})

test('cerrar la caja contando billetes, con diferencia', async () => {
  await entrar('Caja')
  expect(within(screen.getByRole('navigation')).queryByRole('link', { name: 'Precios' })).toBeNull()
  await ir('Caja')
  await tocar('Cerrar turno')
  await escribir('$ 1.000', '3')
  const dialogo = screen.getByRole('dialog', { name: 'Cerrar Caja 1' })
  await persona.click(within(dialogo).getByRole('button', { name: 'Cerrar turno' }))
  expect((await screen.findByRole('alert')).textContent).toContain('no coincide')
  await escribir('Motivo de la diferencia', 'Prueba')
  await persona.click(within(dialogo).getByRole('button', { name: 'Cerrar turno' }))
  expect(await screen.findByText(/^Faltan/)).toBeTruthy()
  await ir('Nueva venta')
  expect(await screen.findByRole('button', { name: 'Abrir turno' })).toBeTruthy()
})

test('armar un pedido sugerido, enviarlo y recibirlo', async () => {
  await entrar('Farmacéutico')
  await ir('Reponer')
  await persona.click((await screen.findAllByRole('button', { name: 'Armar pedido' }))[0]!)
  await tocar('Marcar como enviado')
  await tocar('Recibir mercadería')
  await escribir('Número de factura o remito', 'R-1')
  for (const lote of screen.getAllByLabelText('Lote')) await persona.type(lote, 'PANT')
  for (const vence of screen.getAllByLabelText('Vence')) await persona.type(vence, '2030-04')
  await tocar('Ingresar al stock')
  expect(await screen.findByText('Recibido')).toBeTruthy()
})

test('presentar recetas y registrar un débito', async () => {
  await entrar('Farmacéutico')
  await ir('Obras sociales')
  await persona.click(await screen.findByRole('link', { name: /^Prepaga Cumbre/ }))
  await tocar(/^Presentar \d+ recetas/)
  await tocar('Registrar cobro')
  await persona.click(screen.getAllByRole('checkbox')[0]!)
  await persona.type(await screen.findByLabelText(/^Motivo del débito/), 'Falta firma')
  await tocar(/^Registrar cobro de/)
  expect(await screen.findByText('Debitada')).toBeTruthy()
})

test('cada sección abre sin errores y las listas no repiten claves', async () => {
  const quejas: unknown[] = []
  const original = console.error
  console.error = (...m) => { quejas.push(m[0]) }
  await entrar('Titular')
  for (const s of ['Stock', 'Caja', 'Ventas', 'Obras sociales', 'Clientes', 'Reponer', 'Encargos', 'Agenda', 'Tratamientos', 'Promociones', 'Reportes', 'Proveedores', 'Vencimientos', 'Libros', 'Precios', 'Configuración', 'Mi cuenta', 'Más', 'Inicio']) {
    await ir(s)
    await waitFor(() => expect(screen.queryByText('Cargando…')).toBeNull())
    expect(screen.queryByText('Probar de nuevo'), s).toBeNull()
  }
  for (const [s, enlace] of [['Stock', /^Morfina/], ['Clientes', /^Rosa/], ['Proveedores', /^Droguería La/], ['Caja', /^Caja 2, Martín/], ['Ventas', /^Venta \d+/]] as const) {
    await ir(s)
    await persona.click((await screen.findAllByRole('link', { name: enlace }))[0]!)
    await screen.findByRole('link', { name: `Volver a ${s}` })
  }
  console.error = original
  expect(quejas).toEqual([])
})

test('apartar un lote y devolverlo; contar un producto; subir precios; cobrar una cuenta', async () => {
  await entrar('Titular')
  await ir('Vencimientos')
  const porApartar = await screen.findAllByRole('button', { name: 'Apartar' })
  await persona.click(porApartar[0]!)
  await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Apartar' }).length).toBe(porApartar.length - 1))
  const antes = screen.getAllByRole('button', { name: 'Registrar devolución' }).length
  await persona.click(screen.getAllByRole('button', { name: 'Registrar devolución' })[0]!)
  await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Registrar devolución' }).length).toBe(antes - 1))

  await ir('Stock')
  await escribir('Buscar producto', 'morfina')
  await persona.click(await screen.findByRole('link', { name: /^Morfina/ }))
  await tocar('Contar')
  const [primero] = await screen.findAllByLabelText(/^Lote/)
  await persona.clear(primero!)
  await persona.type(primero!, '7')
  await tocar('Guardar conteo')
  expect(await screen.findByText(/Conteo de estante$/)).toBeTruthy()

  await ir('Precios')
  // La lista aparece vacía y se completa cuando llegan los laboratorios.
  await screen.findByRole('option', { name: 'Jarilla' })
  await persona.selectOptions(screen.getByLabelText('Laboratorio'), 'Jarilla')
  await tocar('Ver cómo quedan')
  await tocar('Aplicar precios nuevos')
  expect(await screen.findByText(/^Listo: cambió/)).toBeTruthy()

  await ir('Clientes')
  const deudor = (await screen.findAllByRole('row', { name: /\$/ }))[0]!
  await persona.click(within(deudor).getByRole('link'))
  await tocar('Cobrar')
  const dialogo = await screen.findByRole('dialog', { name: /^Cobrar a/ })
  await persona.click(within(dialogo).getByRole('button', { name: 'Cobrar' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Cobrar' })).toBeNull())
})

test('si el servidor está despertando, espera y entra solo', async () => {
  let dormido = 2
  const anterior = usarTransporte(async (p) => dormido-- > 0 ? new Response('<html>', { status: 502 }) : anterior(p))
  try {
    olvidarTodo()
    render(<MemoryRouter><App /></MemoryRouter>)
    expect(await screen.findByRole('progressbar', { name: 'Conectando con el servidor' })).toBeTruthy()
    await persona.click(await screen.findByRole('button', { name: /^Titular/ }, { timeout: 10_000 }))
    await screen.findByRole('heading', { name: 'Para hacer hoy' })
  } finally { usarTransporte(anterior) }
})

test('el recorrido prepara una venta, se cobra y se imprime el comprobante', async () => {
  localStorage.clear()
  let impresiones = 0
  window.print = () => { impresiones++ }
  await entrar('Titular')
  await tocar('Empezar el recorrido')
  const recorrido = await screen.findByRole('complementary', { name: 'Recorrido' })
  expect(within(recorrido).getByText('Paso 1 de 4')).toBeTruthy()
  await tocar(/^Cobrar \$/)
  await screen.findByText('La venta quedó registrada')
  await tocar('Imprimir')
  expect(impresiones).toBe(1)
  const papel = document.querySelector('body > .papel')!.textContent
  expect(papel).toContain('Sin valor fiscal')
  expect(papel).toContain('Enalapril')
  for (const titulo of ['Lo que está por vencer', 'El cierre de caja es a ciegas', 'Cómo viene la farmacia']) {
    await tocar('Siguiente')
    await within(recorrido).findByRole('heading', { name: titulo })
  }
  await tocar('Terminar')
  expect(await screen.findByRole('button', { name: 'Ver el recorrido' })).toBeTruthy()
})
