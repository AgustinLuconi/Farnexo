/**
 * Datos inventados para probar la aplicación. Personas, laboratorios, droguerías y obras sociales no existen,
 * y los precios y porcentajes son solo ejemplos.
 * El movimiento se genera usando los mismos servicios que usa la pantalla, así los números siempre cierran.
 */
import type { Venta } from '../../compartido/esquemas.ts'
import { finDeMes, fechaArgentina, sumarDias } from '../../compartido/fechas.ts'
import { BILLETES, exigeReceta, type Condicion } from '../../compartido/reglas.ts'
import type { Usuario } from '../../compartido/tipos.ts'
import { cifrarClave } from '../claves.ts'
import { sqlDisponible, type Contexto } from '../contexto.ts'
import { una, type Db } from '../db.ts'
import { ErrorNegocio } from '../errores.ts'
import { guardarCliente, cobrarCuenta } from '../servicios/clientes.ts'
import { cobrarPresentacion, presentar } from '../servicios/obras-sociales.ts'
import { armarPedidoSugerido, enviarPedido, recibirPedido, sugerencias, verPedido } from '../servicios/pedidos.ts'
import { pagarProveedor, verProveedor } from '../servicios/proveedores.ts'
import { CLAVE_EJEMPLO, USUARIOS_EJEMPLO } from './usuarios.ts'
import { apartarLote, moverStock, obtenerOCrearLote } from '../servicios/stock.ts'
import { abrirTurno, cerrarTurno, moverCaja } from '../servicios/turnos.ts'
import { cotizar, vender } from '../servicios/ventas.ts'
import { atenderCita, cerrarCita, reservarCita } from '../servicios/agenda.ts'
import { controlarEnvase, crearEncargo, prepararEncargo } from '../servicios/encargos.ts'
import { crearPromocion } from '../servicios/promociones.ts'
import { pedirTransferencia } from '../servicios/transferencias.ts'
import { seguirTratamiento } from '../servicios/tratamientos.ts'

const DIAS = 32
const LABORATORIOS = ['Zonda', 'Algarrobo', 'Tunuyán', 'Jarilla']
const PROVEEDORES = [
  ['Droguería La Acequia', '30000000017', 1, 60],
  ['Droguería Los Álamos', '30000000025', 1, 90],
  ['Distribuidora Portezuelo', '30000000033', 3, 30],
] as const
const PLANES = [
  // obra social, plan, cobertura, crónicos, validez, productos, envases, días para presentar, token
  ['Obra Social Viñateros', 'Activos', 40, 70, 30, 2, 2, 30, true],
  ['Obra Social Viñateros', 'Jubilados', 60, 80, 30, 3, 2, 30, true],
  ['Mutual del Oeste', 'General', 50, 70, 30, 3, 2, 45, false],
  ['Prepaga Cumbre', 'Plan 210', 40, 70, 60, 4, 3, 60, true],
] as const

// nombre, droga, concentración, forma, unidades, laboratorio, proveedor, condición, crónico, precio en pesos, reserva, objetivo, ventas por semana
type Ficha = [string, string, string, string, number, number, number, Condicion, boolean, number, number, number, number]
const PRODUCTOS: Ficha[] = [
  ['Ibuzonda 400', 'Ibuprofeno', '400 mg', 'Comprimidos', 20, 0, 0, 'libre', false, 6900, 8, 40, 9],
  ['Ibuprofeno Jarilla 400', 'Ibuprofeno', '400 mg', 'Comprimidos', 20, 3, 0, 'libre', false, 4800, 6, 30, 5],
  ['Ibuzonda 600', 'Ibuprofeno', '600 mg', 'Comprimidos', 20, 0, 0, 'receta', false, 9400, 6, 30, 5],
  ['Paracetamol Algarrobo 500', 'Paracetamol', '500 mg', 'Comprimidos', 16, 1, 1, 'libre', false, 3900, 8, 40, 9],
  ['Termizonda 1 g', 'Paracetamol', '1 g', 'Comprimidos', 20, 0, 0, 'receta', false, 7200, 5, 24, 3],
  ['Amoxitun 500', 'Amoxicilina', '500 mg', 'Cápsulas', 21, 2, 1, 'archivada', false, 14800, 5, 24, 5],
  ['Amoxicilina Jarilla 500', 'Amoxicilina', '500 mg', 'Cápsulas', 21, 3, 1, 'archivada', false, 10900, 4, 20, 2],
  ['Azitrozonda 500', 'Azitromicina', '500 mg', 'Comprimidos', 3, 0, 0, 'archivada', false, 12600, 3, 14, 2],
  ['Enalapril Tunuyán 10', 'Enalapril', '10 mg', 'Comprimidos', 30, 2, 1, 'receta', true, 8700, 6, 34, 6],
  ['Enazonda 10', 'Enalapril', '10 mg', 'Comprimidos', 30, 0, 0, 'receta', true, 11900, 3, 16, 2],
  ['Losartán Algarrobo 50', 'Losartán', '50 mg', 'Comprimidos', 30, 1, 1, 'receta', true, 13500, 6, 34, 6],
  ['Losartán Jarilla 50', 'Losartán', '50 mg', 'Comprimidos', 30, 3, 1, 'receta', true, 9900, 4, 20, 3],
  ['Metformina Tunuyán 850', 'Metformina', '850 mg', 'Comprimidos', 30, 2, 0, 'receta', true, 10200, 5, 30, 4],
  ['Atorvalgar 20', 'Atorvastatina', '20 mg', 'Comprimidos', 30, 1, 1, 'receta', true, 18600, 4, 24, 3],
  ['Atorvastatina Jarilla 20', 'Atorvastatina', '20 mg', 'Comprimidos', 30, 3, 0, 'receta', true, 13200, 3, 16, 2],
  ['Levotiroxina Tunuyán 100', 'Levotiroxina', '100 mcg', 'Comprimidos', 50, 2, 0, 'receta', true, 15400, 5, 26, 3],
  ['Omezonda 20', 'Omeprazol', '20 mg', 'Cápsulas', 28, 0, 0, 'receta', true, 12800, 5, 28, 4],
  ['Omeprazol Algarrobo 20', 'Omeprazol', '20 mg', 'Cápsulas', 28, 1, 1, 'receta', true, 9300, 4, 20, 3],
  ['Loratadina Jarilla 10', 'Loratadina', '10 mg', 'Comprimidos', 10, 3, 0, 'libre', false, 5600, 4, 20, 3],
  ['Salbutun aerosol', 'Salbutamol', '100 mcg', 'Aerosol', 1, 2, 1, 'receta', true, 11300, 3, 16, 2],
  ['Clonazonda 0,5', 'Clonazepam', '0,5 mg', 'Comprimidos', 30, 0, 1, 'archivada', false, 9800, 4, 20, 3],
  ['Alprazolam Algarrobo 0,5', 'Alprazolam', '0,5 mg', 'Comprimidos', 30, 1, 1, 'archivada', false, 10400, 3, 16, 2],
  ['Metiltun 10', 'Metilfenidato', '10 mg', 'Comprimidos', 30, 2, 0, 'restringida', false, 24500, 2, 10, 1],
  ['Morfina Algarrobo 10', 'Morfina', '10 mg', 'Comprimidos', 20, 1, 0, 'restringida', false, 28700, 2, 8, 1],
  ['Diclofenac Zonda 75', 'Diclofenac', '75 mg', 'Comprimidos', 15, 0, 0, 'receta', false, 8100, 4, 22, 3],
  ['Solución fisiológica 500 ml', 'Cloruro de sodio', '0,9 %', 'Solución', 1, 3, 2, 'libre', false, 3200, 6, 30, 4],
  ['Alcohol 70 % 250 ml', 'Etanol', '70 %', 'Solución', 1, 3, 2, 'libre', false, 2900, 6, 30, 5],
  ['Protector solar FPS 50', 'Filtros solares', 'FPS 50', 'Emulsión', 1, 3, 2, 'libre', false, 21900, 4, 18, 3],
  ['Repelente en aerosol', 'Icaridina', '20 %', 'Aerosol', 1, 1, 2, 'libre', false, 8800, 5, 24, 4],
  ['Suero oral en sobres', 'Sales de rehidratación', '', 'Polvo', 4, 1, 2, 'libre', false, 4300, 4, 20, 3],
]
const CLIENTES: [string, string, number, [number, string][]][] = [
  ['Rosa Quiroga', '10000001', 80000, [[2, 'VJ-40118']]],
  ['Héctor Molina', '10000002', 60000, [[2, 'VJ-40125']]],
  ['Silvia Páez', '20000003', 0, [[1, 'VA-71002']]],
  ['Darío Funes', '20000004', 100000, [[3, 'MO-5530']]],
  ['Noelia Arce', '30000005', 0, [[4, 'PC-210-88']]],
  ['Jorge Lucero', '10000006', 50000, [[3, 'MO-5541']]],
  ['Paula Videla', '30000007', 0, [[1, 'VA-71040']]],
  ['Emilia Godoy', '40000008', 0, [[4, 'PC-210-93']]],
  ['Ramiro Castro', '30000009', 40000, []],
]
const CLUB = ['Rosa Quiroga', 'Silvia Páez', 'Noelia Arce', 'Ramiro Castro', 'Emilia Godoy']
const MEDICOS = [['Dra. Inés Balmaceda', '10021'], ['Dr. Pablo Oro', '10087'], ['Dra. Julieta Nievas', '10142']] as const

/** Azar repetible: con la misma semilla salen siempre los mismos datos. */
function crearAzar(semilla: number) {
  let a = semilla
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Código EAN-13 con prefijo 20, reservado para uso interno: no coincide con el de ningún producto real. */
function codigoInterno(n: number): string {
  const base = `20${String(n).padStart(10, '0')}`
  const suma = [...base].reduce((t, d, i) => t + Number(d) * (i % 2 ? 3 : 1), 0)
  return base + ((10 - (suma % 10)) % 10)
}

export async function cargarEjemplo(db: Db, ahora = new Date(), avance: (parte: number) => void = () => {}) {
  if (await una(db, 'SELECT 1 FROM usuario')) throw new Error('La base ya tiene datos: el ejemplo se carga solo en una base vacía.')
  const azar = crearAzar(1412)
  const elegir = <T>(lista: readonly T[]) => lista[Math.floor(azar() * lista.length)]!
  const hoy = fechaArgentina(ahora)

  const hash = await cifrarClave(CLAVE_EJEMPLO)
  // La primera sucursal la crea la migración. Acá se le pone nombre y se suma otra.
  await db.filas(`UPDATE sucursal SET nombre = 'Centro', direccion = 'Calle de ejemplo 123' WHERE id = 1`)
  await db.filas(`INSERT INTO sucursal (nombre, direccion) VALUES ('Norte', 'Avenida de ejemplo 456')`)
  const usuarios: Usuario[] = []
  for (const u of USUARIOS_EJEMPLO) {
    const sucursalId = u.usuario === 'norte' ? 2 : 1
    usuarios.push({ ...(await una<Usuario>(db, 'INSERT INTO usuario (nombre, usuario, clave_hash, rol, sucursal_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, nombre, usuario, rol, sucursal_id',
      [u.nombre, u.usuario, hash, u.rol, sucursalId]))!, sucursal: '' })
  }
  const [titular, farmaceutico, cajera, norte] = usuarios as [Usuario, Usuario, Usuario, Usuario]
  const como = (usuario: Usuario, momento: Date): Contexto => ({ db, usuario, ahora: momento })
  const momento = (fecha: string, hora: number) => new Date(new Date(`${fecha}T00:00:00-03:00`).getTime() + hora * 3_600_000)

  await db.filas('INSERT INTO configuracion VALUES (1, 90, 30, 1000000000, 5)')
  for (const [n, s] of [['Caja 1', 1], ['Caja 2', 1], ['Caja 1', 2]]) await db.filas('INSERT INTO caja (nombre, sucursal_id) VALUES ($1, $2)', [n, s])
  for (const n of LABORATORIOS) await db.filas('INSERT INTO laboratorio (nombre) VALUES ($1)', [n])
  for (const [nombre, cuit, entrega, devolucion] of PROVEEDORES) {
    await db.filas('INSERT INTO proveedor (nombre, cuit, dias_entrega, dias_devolucion) VALUES ($1, $2, $3, $4)', [nombre, cuit, entrega, devolucion])
  }
  for (const [obra, ...plan] of PLANES) {
    await db.filas('INSERT INTO obra_social (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [obra])
    await db.filas(`INSERT INTO plan (obra_social_id, nombre, cobertura, cobertura_cronica, dias_validez, max_productos, max_envases, dias_presentar, pide_token)
                    SELECT id, $2, $3, $4, $5, $6, $7, $8, $9 FROM obra_social WHERE nombre = $1`, [obra, ...plan])
  }

  const primerDia = sumarDias(hoy, -DIAS)
  const inicio = como(titular, momento(primerDia, 8))
  for (const [nombre, dni, limiteCredito, afiliaciones] of CLIENTES) {
    await guardarCliente(inicio, null, { nombre, dni, telefono: '', limiteCredito: limiteCredito * 100, club: CLUB.includes(nombre), aceptaAvisos: nombre !== 'Jorge Lucero', afiliaciones: afiliaciones.map(([planId, numero]) => ({ planId, numero })) })
  }
  const vencimientoEn = (dias: number) => finDeMes(sumarDias(hoy, dias).slice(0, 7))
  let nroLote = 100
  const lote = () => `L${++nroLote}`

  for (const [i, p] of PRODUCTOS.entries()) {
    const [nombre, droga, concentracion, forma, unidades, lab, prov, condicion, cronico, precio, reserva, objetivo] = p
    const { id } = (await una<{ id: number }>(db,
      `INSERT INTO producto (codigo_barras, nombre, droga, concentracion, forma, unidades, laboratorio_id, proveedor_id, condicion, cronico, precio, costo, reserva, objetivo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
      [codigoInterno(i + 1), nombre, droga, concentracion, forma, unidades, lab + 1, prov + 1, condicion, cronico, precio * 100, Math.round(precio * 72), reserva, objetivo]))!
    // Dos lotes por producto. En algunos, el primero vence pronto para que haya algo que mirar en Vencimientos.
    const dias = [310, 45, 260, 400, 75, 340, 20, 290][i % 8]!
    await db.transaccion(async (tx) => {
      const partidas = [[titular, 0.3, dias], [titular, 0.35, dias + 210], [norte, i % 5 === 0 ? 1.1 : 0.7, 320]] as const
      for (const [quien, parte, vence] of partidas) {
        await moverStock({ ...como(quien, inicio.ahora), db: tx }, { loteId: await obtenerOCrearLote(tx, id, lote(), vencimientoEn(vence)), cantidad: Math.ceil(objetivo * parte), tipo: 'ajuste', detalle: 'Stock inicial' })
      }
    })
  }
  const fichas = await db.filas<{ id: number; precio: number; condicion: Condicion; cronico: boolean }>('SELECT id, precio, condicion, cronico FROM producto ORDER BY id')
  const promo = (nombre: string, tipo: 'porcentaje' | 'segunda_unidad', valor: number, de: { productoId?: number; laboratorioId?: number }, soloClub = false) =>
    crearPromocion(inicio, { nombre, tipo, valor, productoId: de.productoId ?? null, laboratorioId: de.laboratorioId ?? null, desde: primerDia, hasta: sumarDias(hoy, 20), soloClub })
  await promo('Verano: 20 % en protector solar', 'porcentaje', 20, { productoId: 28 })
  await promo('Repelente: segunda unidad al 50 %', 'segunda_unidad', 50, { productoId: 29 })
  await promo('Club: 15 % en Zonda de venta libre', 'porcentaje', 15, { laboratorioId: 1 }, true)
  for (const s of [['Control de presión', 10, 0], ['Aplicación de inyectable', 15, 600_000], ['Aplicación de vacuna', 20, 900_000]]) {
    await db.filas('INSERT INTO servicio (nombre, minutos, precio) VALUES ($1, $2, $3)', s)
  }
  const urna = PRODUCTOS.flatMap((p, i) => Array<number>(p[12]).fill(i))
  let cuir = 0

  async function venderAlgo(usuario: Usuario, cuando: Date) {
    const ctx = como(usuario, cuando)
    const elegidos = [...new Set(Array.from({ length: 1 + Math.floor(azar() * 2.4) }, () => elegir(urna)))].map((i) => fichas[i]!)
    const conReceta = elegidos.some((f) => exigeReceta(f.condicion))
    const n = Math.floor(azar() * CLIENTES.length)
    const [nombre, dni, limite, afiliaciones] = CLIENTES[n]!
    const planId = conReceta && azar() < 0.8 ? (afiliaciones[0]?.[0] ?? null) : null
    const items = elegidos.map((f) => ({ ...f, productoId: f.id, cantidad: azar() < 0.15 ? 2 : 1 }))
    const [medico, matricula] = elegir(MEDICOS)
    const conCliente = azar() < 0.35
    const medio = limite > 0 && azar() < 0.18 ? 'cuenta' : elegir(['efectivo', 'efectivo', 'debito', 'credito', 'transferencia'] as const)
    const venta: Venta = {
      clave: crypto.randomUUID(),
      items: items.map(({ productoId, cantidad }) => ({ productoId, cantidad })),
      encargoId: null,
      clienteId: planId || conCliente || medio === 'cuenta' ? n + 1 : null,
      planId,
      receta: conReceta ? {
        cuir: `EJ-${String(++cuir).padStart(6, '0')}`, fecha: sumarDias(fechaArgentina(cuando), -Math.floor(azar() * 12)),
        medico, matricula, retiraNombre: nombre, retiraDni: dni, token: '123456',
      } : null,
      pagos: [],
    }
    // El importe lo calcula el servidor, que conoce las promociones vigentes.
    const { aCargo } = await cotizar(ctx, venta)
    if (aCargo > 0) venta.pagos = [{ medio, importe: aCargo }]
    // Si faltó stock o se pasó del límite de la cuenta, ese cliente se va sin comprar. Como en la vida.
    await vender(ctx, venta).catch((e: unknown) => { if (!(e instanceof ErrorNegocio)) throw e })
  }

  async function cerrar(usuario: Usuario, turnoId: number, cuando: Date, desvio = 0) {
    const { total } = (await una<{ total: number }>(db,
      `SELECT (t.fondo + coalesce(sum(m.importe) FILTER (WHERE m.medio = 'efectivo'), 0))::bigint AS total
       FROM turno t LEFT JOIN movimiento_caja m ON m.turno_id = t.id WHERE t.id = $1 GROUP BY t.id`, [turnoId]))!
    let resto = total + desvio
    const billetes: Record<string, number> = {}
    for (const b of BILLETES) {
      billetes[b] = Math.floor(resto / (b * 100))
      resto -= billetes[b]! * b * 100
    }
    await cerrarTurno(como(usuario, cuando), { billetes, monedas: resto, motivo: desvio ? 'Vuelto mal dado, no se encontró el error' : '' })
  }

  for (let d = DIAS; d > 0; d--) {
    const fecha = sumarDias(hoy, -d)
    const turnosDelDia = [[cajera, 1, 8.5], [farmaceutico, 2, 15.5], [norte, 3, 9]] as const
    for (const [usuario, cajaId, desde] of turnosDelDia) {
      const { id } = await abrirTurno(como(usuario, momento(fecha, desde)), cajaId, 3_000_000)
      const cantidad = 2 + Math.floor(azar() * 4)
      for (let i = 0; i < cantidad; i++) await venderAlgo(usuario, momento(fecha, desde + 0.3 + i * 1.1 + azar()))
      if (d % 9 === 4 && cajaId === 1) await moverCaja(como(usuario, momento(fecha, desde + 5.9)), { tipo: 'gasto', importe: 450_000, detalle: 'Artículos de limpieza' })
      await cerrar(usuario, id, momento(fecha, desde + 6), d === 6 && cajaId === 2 ? -200_000 : 0)
    }
    // Reposición dos veces por semana. La última queda sin hacer, para que haya sugerencias.
    if (d % 4 === 0 && d > 5) {
      for (const quien of [farmaceutico, norte]) {
        const ctx = como(quien, momento(fecha, 22))
        for (const proveedorId of new Set((await sugerencias(ctx)).map((s) => s.proveedorId))) {
          const { id } = await armarPedidoSugerido(ctx, proveedorId)
          await enviarPedido(ctx, id)
          const pedido = await verPedido(ctx, id)
          await recibirPedido(como(quien, momento(fecha, 23)), id, {
            comprobante: `R-${String(1000 + id)}`,
            items: pedido.items.map((i) => ({ productoId: i.productoId, cantidad: i.cantidad, costo: i.costo, lote: lote(), vencimiento: sumarDias(hoy, 300 + Math.floor(azar() * 200)).slice(0, 7) })),
          })
        }
      }
    }
    // Presentación de los planes 1 y 2 a mitad de período. Una ya se cobró, con un débito.
    if (d === 14) {
      const ctx = como(farmaceutico, momento(fecha, 23.5))
      for (const planId of [1, 2]) {
        const recetas = await db.filas<{ id: number }>(`SELECT id FROM receta WHERE plan_id = $1 AND estado = 'pendiente' ORDER BY id`, [planId])
        if (recetas.length === 0) continue
        const { id } = await presentar(ctx, planId, recetas.map((r) => r.id))
        if (planId === 1) await cobrarPresentacion(como(farmaceutico, momento(sumarDias(hoy, -3), 12)), id, { debitos: [{ recetaId: recetas[0]!.id, motivo: 'Falta el DNI de quien retiró', refacturable: true }] })
      }
    }
    avance((DIAS - d + 1) / (DIAS + 1))
  }

  /** Lo que está pasando ahora: encargos en cada etapa, tratamientos por terminar, una transferencia y la agenda. */
  async function cargarMostrador() {
    const ctx = como(farmaceutico, ahora)
    const encargar = (n: number, canal: 'telefono' | 'whatsapp' | 'mostrador', minutos: number, items: [number, number][], nota = '') => {
      const [nombre] = CLIENTES[n]!
      return crearEncargo(ctx, { clienteId: n + 1, nombre, telefono: '', canal, nota, minutos, items: items.map(([productoId, cantidad]) => ({ productoId, cantidad })) })
    }
    // Con lo que haya en stock, para que siempre se puedan preparar.
    const libres = await db.filas<{ id: number }>(
      `SELECT p.id FROM producto p WHERE ${sqlDisponible('p.id', '1', '$1')} >= 4 AND p.condicion IN ('libre', 'receta') ORDER BY p.id`, [hoy])
    const de = (i: number) => libres[i % libres.length]!.id
    await encargar(7, 'whatsapp', 45, [[de(0), 1], [de(5), 1]], 'Pasa después del trabajo')
    await encargar(8, 'telefono', 90, [[de(2), 2]])
    const enCurso = await encargar(3, 'whatsapp', 25, [[de(6), 1], [de(3), 1]])
    await prepararEncargo(ctx, enCurso.id)
    const listo = await encargar(4, 'mostrador', 15, [[de(1), 1]])
    await prepararEncargo(ctx, listo.id)
    const codigo = (await una<{ codigoBarras: string }>(db, 'SELECT codigo_barras FROM producto WHERE id = $1', [de(1)]))!.codigoBarras
    await controlarEnvase(ctx, listo.id, codigo)

    const cronicos = await db.filas<{ clienteId: number; productoId: number }>(
      `SELECT DISTINCT ON (v.cliente_id) v.cliente_id, i.producto_id FROM venta v JOIN venta_item i ON i.venta_id = v.id JOIN producto p ON p.id = i.producto_id
       WHERE v.cliente_id IS NOT NULL AND p.cronico AND p.unidades > 1 ORDER BY v.cliente_id, v.id`)
    for (const [i, t] of cronicos.slice(0, 6).entries()) await seguirTratamiento(ctx, { ...t, porDia: i % 3 === 1 ? 2 : 1 })

    const [falta] = (await sugerencias(ctx)).filter((s) => s.sobraEn)
    if (falta?.sobraEn) await pedirTransferencia(ctx, { origenId: 2, items: [{ productoId: falta.productoId, cantidad: falta.sobraEn.cantidad }] })
    await pedirTransferencia(como(norte, ahora), { origenId: 1, items: [{ productoId: de(4), cantidad: 2 }] })

    await citasDeEjemplo(db, ahora)
  }

  // Un conteo reciente encontró un vencido en el estante y otros lotes que vencen pronto.
  await db.transaccion(async (tx) => {
    const ctx = { ...como(farmaceutico, momento(sumarDias(hoy, -2), 22)), db: tx }
    for (const [productoId, dias, cantidad] of [[28, -35, 3], [16, 15, 4], [19, 40, 6], [9, 65, 5], [14, 70, 3]] as const) {
      const id = await obtenerOCrearLote(tx, productoId, lote(), vencimientoEn(dias))
      await moverStock(ctx, { loteId: id, cantidad, tipo: 'ajuste', detalle: 'Conteo de estantes' })
    }
  })

  // Lo de hoy: una caja trabajando y otra lista para que venda quien prueba.
  const desde = Math.max(ahora.getTime() - 3 * 3_600_000, momento(hoy, 0).getTime())
  const parte = (p: number) => new Date(desde + (ahora.getTime() - desde) * p)
  await abrirTurno(como(cajera, parte(0)), 1, 3_000_000)
  for (let i = 1; i <= 5; i++) await venderAlgo(cajera, parte(i / 7))
  await abrirTurno(como(titular, parte(0.8)), 2, 3_000_000)
  await abrirTurno(como(norte, parte(0)), 3, 3_000_000)
  for (let i = 1; i <= 3; i++) await venderAlgo(norte, parte(i / 5))

  const deudores = await db.filas<{ clienteId: number; saldo: number }>('SELECT cliente_id, sum(importe)::bigint AS saldo FROM movimiento_cliente GROUP BY 1 HAVING sum(importe) > 0 ORDER BY 1')
  if (deudores[0]) await cobrarCuenta(como(cajera, parte(0.9)), deudores[0].clienteId, { importe: Math.ceil(deudores[0].saldo / 2), medio: 'efectivo' })
  for (const id of [1, 2]) {
    const { saldo } = await verProveedor(como(titular, parte(0.9)), id)
    if (saldo > 0) await pagarProveedor(como(titular, parte(0.9)), id, { importe: Math.round(saldo * 0.6), detalle: 'Transferencia' })
  }
  const primero = (await una<{ id: number }>(db, `SELECT lote_id AS id FROM existencia WHERE cantidad > 0 AND sucursal_id = 1 AND vencimiento BETWEEN $1::date AND $1::date + 90 ORDER BY vencimiento LIMIT 1`, [hoy]))
  if (primero) await apartarLote(como(farmaceutico, parte(0.9)), primero.id, true)
  await cargarMostrador()
  avance(1)
}

/** Horario, servicio y cliente. Los servicios son control de presión, inyectable y vacuna. */
const CITAS: [hora: string, servicioId: number, cliente: number][][] = [
  [['09:30', 1, 0], ['10:15', 1, 4], ['11:00', 3, 1], ['16:30', 2, 5], ['17:30', 3, 2], ['19:00', 2, 8]],
  [['10:00', 1, 1], ['10:30', 2, 5], ['11:15', 3, 6]],
]

/** Citas para hoy y mañana, si ese día todavía no tiene ninguna. Las que ya pasaron quedan atendidas. */
export async function citasDeEjemplo(db: Db, ahora = new Date()) {
  const persona = async (usuario: string) => (await una<Usuario>(db, 'SELECT id, nombre, usuario, rol, sucursal_id FROM usuario WHERE usuario = $1', [usuario]))!
  const farmaceutico = await persona('farmaceutico')
  const cajera = await persona('caja')
  const siSePuede = async <T>(hacer: Promise<T>) => {
    try { return await hacer } catch (e) { if (e instanceof ErrorNegocio) return undefined; throw e }
  }
  for (const [dias, citas] of CITAS.entries()) {
    const fecha = sumarDias(fechaArgentina(ahora), dias)
    if (await una(db, `SELECT 1 FROM cita WHERE sucursal_id = $1 AND (inicio AT TIME ZONE 'America/Argentina/Buenos_Aires')::date = $2::date LIMIT 1`, [farmaceutico.sucursalId, fecha])) continue
    // Se reservaron a primera hora, antes de que empiece la primera.
    const temprano: Contexto = { db, usuario: farmaceutico, ahora: new Date(`${fecha}T08:00:00-03:00`) }
    for (const [hora, servicioId, n] of citas) {
      const cita = await siSePuede(reservarCita(temprano, { servicioId, clienteId: n + 1, nombre: CLIENTES[n]![0], telefono: '', fecha, hora, nota: '' }))
      if (!cita || new Date(`${fecha}T${hora}:00-03:00`).getTime() + 20 * 60_000 > ahora.getTime()) continue
      // Sin la caja abierta no se puede cobrar: esa persona no vino.
      const atendida = await siSePuede(atenderCita({ db, usuario: cajera, ahora }, cita.id, 'efectivo').then(() => true))
      if (!atendida) await cerrarCita(temprano, cita.id, 'ausente')
    }
  }
}
