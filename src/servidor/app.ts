/**
 * La API. No sabe si corre en Node con PostgreSQL o dentro del navegador con PGlite:
 * recibe la base, el manejo de la sesión y el reloj desde afuera.
 */
import { Hono, type Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import * as E from '../compartido/esquemas.ts'
import type { Opcion, Rol, Salud, Usuario } from '../compartido/tipos.ts'
import { claveCorrecta, huella, nuevoToken } from './claves.ts'
import type { Contexto } from './contexto.ts'
import { esRepetido, una, type Db } from './db.ts'
import { CLAVE_EJEMPLO, USUARIOS_EJEMPLO } from './datos/usuarios.ts'
import { ErrorNegocio } from './errores.ts'
import * as clientes from './servicios/clientes.ts'
import * as agenda from './servicios/agenda.ts'
import * as catalogos from './servicios/catalogos.ts'
import * as configuracion from './servicios/configuracion.ts'
import * as consultas from './servicios/consultas.ts'
import * as encargos from './servicios/encargos.ts'
import * as equipo from './servicios/equipo.ts'
import * as obras from './servicios/obras-sociales.ts'
import * as pedidos from './servicios/pedidos.ts'
import * as productos from './servicios/productos.ts'
import * as promociones from './servicios/promociones.ts'
import * as proveedores from './servicios/proveedores.ts'
import * as reportes from './servicios/reportes.ts'
import * as stock from './servicios/stock.ts'
import * as transferencias from './servicios/transferencias.ts'
import * as tratamientos from './servicios/tratamientos.ts'
import * as turnos from './servicios/turnos.ts'
import * as ventas from './servicios/ventas.ts'

/** Dónde se guarda el token de la sesión: una cookie en el servidor, una variable en la demo. */
export interface Sesion {
  leer(c: Context): string | undefined
  guardar(c: Context, token: string): void
  borrar(c: Context): void
}
interface Opciones {
  db: Db
  sesion: Sesion
  reloj?: () => Date
  /** Muestra en el ingreso los usuarios de prueba. Solo para bases con datos inventados. */
  ejemplo?: boolean
  /** Código que hay que saber para crear la farmacia en una base vacía. Sin él, no se puede. */
  instalacion?: string
}
type Entorno = { Variables: { ctx: Contexto } }

const HORAS_SESION = 12
const INTENTOS = 5
const ESPERA_MS = 5 * 60_000

export function crearApp({ db, sesion, reloj = () => new Date(), ejemplo = false, instalacion }: Opciones) {
  const app = new Hono<Entorno>().basePath('/api')
  const fallidos = new Map<string, { cantidad: number; hasta: number }>()

  app.onError((error, c) => {
    if (error instanceof ErrorNegocio) return c.json({ mensaje: error.message, codigo: error.codigo }, error.estado)
    if (error instanceof z.ZodError) return c.json({ mensaje: error.issues[0]!.message, codigo: 'datos', campo: error.issues[0]!.path.join('.') }, 400)
    if (error instanceof HTTPException) return c.json({ mensaje: 'Pedido inválido.', codigo: 'datos' }, error.status)
    if (error instanceof SyntaxError) return c.json({ mensaje: 'Los datos llegaron mal armados.', codigo: 'datos' }, 400)
    if (esRepetido(error)) return c.json({ mensaje: 'Otra persona acaba de cargar lo mismo. Actualizá y fijate.', codigo: 'repetido' }, 409)
    console.error(error)
    return c.json({ mensaje: 'Algo falló en el servidor y no se guardó nada. Probá de nuevo.', codigo: 'interno' }, 500)
  })
  app.notFound((c) => c.json({ mensaje: 'Esa dirección no existe.', codigo: 'no_encontrado' }, 404))

  // Exigir JSON evita que un formulario de otro sitio dispare acciones con la cookie de la persona.
  app.use(async (c, next) => {
    if (c.req.method !== 'GET' && !c.req.header('content-type')?.startsWith('application/json')) {
      throw new ErrorNegocio('Se esperaban datos en formato JSON.', 400, 'datos')
    }
    await next()
  })

  app.get('/salud', async (c) => {
    await db.filas('SELECT 1')
    const salud: Salud = {
      ok: true, ejemplo, instalar: instalacion !== undefined && !(await una(db, 'SELECT 1 FROM usuario LIMIT 1')),
      accesos: ejemplo ? USUARIOS_EJEMPLO.map((u) => ({ ...u, clave: CLAVE_EJEMPLO })) : [],
    }
    return c.json(salud)
  })

  /** Cinco intentos fallidos con el mismo nombre obligan a esperar. Devuelve cómo anotar otro. */
  function contarIntentos(nombre: string, ahora: Date) {
    const previos = fallidos.get(nombre)
    if (previos && previos.cantidad >= INTENTOS && previos.hasta > ahora.getTime()) {
      throw new ErrorNegocio('Demasiados intentos. Esperá cinco minutos y probá de nuevo.', 429, 'intentos')
    }
    return () => {
      if (fallidos.size > 10_000) fallidos.clear()
      const cantidad = previos && previos.hasta > ahora.getTime() ? previos.cantidad + 1 : 1
      fallidos.set(nombre, { cantidad, hasta: ahora.getTime() + ESPERA_MS })
    }
  }

  async function abrirSesion(c: Context, usuarioId: number, sucursalId: number, ahora: Date) {
    const token = nuevoToken()
    await db.filas('DELETE FROM sesion WHERE vence < $1', [ahora])
    await db.filas('INSERT INTO sesion (token_hash, usuario_id, vence, sucursal_id) VALUES ($1, $2, $3, coalesce((SELECT k.sucursal_id FROM turno t JOIN caja k ON k.id = t.caja_id WHERE t.usuario_id = $2 AND t.cerrado IS NULL), $4))',
      [await huella(token), usuarioId, new Date(ahora.getTime() + HORAS_SESION * 3_600_000), sucursalId])
    sesion.guardar(c, token)
  }

  app.post('/ingresar', async (c) => {
    const datos = E.Ingreso.parse(await c.req.json())
    const nombre = datos.usuario.toLowerCase()
    const ahora = reloj()
    const anotarFallo = contarIntentos(nombre, ahora)
    const usuario = await una<Usuario & { claveHash: string }>(db, 'SELECT u.id, u.nombre, u.usuario, u.rol, u.clave_hash, u.sucursal_id, s.nombre AS sucursal FROM usuario u JOIN sucursal s ON s.id = u.sucursal_id WHERE u.usuario = $1 AND u.activo', [nombre])
    if (!usuario || !(await claveCorrecta(datos.clave, usuario.claveHash))) {
      anotarFallo()
      throw new ErrorNegocio('El usuario o la clave no coinciden.', 401, 'ingreso')
    }
    fallidos.delete(nombre)
    await abrirSesion(c, usuario.id, usuario.sucursalId, ahora)
    const { claveHash: _, ...publico } = usuario
    return c.json(publico)
  })

  app.post('/instalar', async (c) => {
    if (instalacion === undefined) throw new ErrorNegocio('Esta farmacia ya está creada.', 403, 'permiso')
    const datos = E.Instalar.parse(await c.req.json())
    const ahora = reloj()
    // Los paréntesis no entran en un nombre de usuario: no se mezcla con los intentos de nadie.
    const anotarFallo = contarIntentos('(instalar)', ahora)
    if ((await huella(datos.codigo)) !== (await huella(instalacion))) {
      anotarFallo()
      throw new ErrorNegocio('El código de instalación no coincide. Está en los registros del servidor.', 403, 'codigo')
    }
    const titular = await equipo.instalar(db, datos)
    await abrirSesion(c, titular.id, titular.sucursalId, ahora)
    return c.json({ ok: true }, 201)
  })

  app.post('/salir', async (c) => {
    const token = sesion.leer(c)
    if (token) await db.filas('DELETE FROM sesion WHERE token_hash = $1', [await huella(token)])
    sesion.borrar(c)
    return c.json({ ok: true })
  })

  // De acá para abajo hay que haber ingresado.
  app.use(async (c, next) => {
    const token = sesion.leer(c)
    const ahora = reloj()
    const usuario = token && (await una<Usuario>(db,
      `SELECT u.id, u.nombre, u.usuario, u.rol, s.sucursal_id, k.nombre AS sucursal FROM sesion s JOIN usuario u ON u.id = s.usuario_id JOIN sucursal k ON k.id = s.sucursal_id
       WHERE s.token_hash = $1 AND s.vence > $2 AND u.activo`, [await huella(token), ahora]))
    if (!usuario) throw new ErrorNegocio('Ingresá con tu usuario para seguir.', 401, 'sin_sesion')
    c.set('ctx', { db, usuario, ahora })
    await next()
  })

  const solo = (...roles: Rol[]) => async (c: Context<Entorno>, next: () => Promise<void>) => {
    if (!roles.includes(c.get('ctx').usuario.rol)) throw new ErrorNegocio('Tu usuario no tiene permiso para hacer esto.', 403, 'permiso')
    await next()
  }
  const tecnico = solo('titular', 'farmaceutico')
  const titular = solo('titular')
  const num = (c: Context, nombre = 'id') => z.coerce.number().int().positive().max(2_147_483_647).parse(c.req.param(nombre))
  const cuerpo = async <T extends z.ZodType>(c: Context, esquema: T): Promise<z.infer<T>> => esquema.parse(await c.req.json())
  const texto = (c: Context) => (c.req.query('q') ?? '').replaceAll('\0', '').slice(0, 80)
  const listo = (c: Context) => c.json({ ok: true })
  const de = (c: Context<Entorno>) => c.get('ctx')

  app.get('/yo', (c) => c.json(de(c).usuario))
  app.get('/sucursales', async (c) => c.json(await db.filas<Opcion>('SELECT id, nombre FROM sucursal ORDER BY id')))
  app.post('/sucursal', tecnico, async (c) => {
    const { sucursalId } = await cuerpo(c, E.CambiarSucursal)
    const turno = await turnos.turnoActual(de(c))
    if (turno && turno.sucursalId !== sucursalId) throw new ErrorNegocio('Cerrá tu turno de caja antes de pasar a otra sucursal.')
    if (!(await una(db, 'UPDATE sesion SET sucursal_id = s.id FROM sucursal s WHERE s.id = $2 AND token_hash = $1 RETURNING 1', [await huella(sesion.leer(c)!), sucursalId]))) {
      throw new ErrorNegocio('Esa sucursal no existe.', 404, 'no_encontrado')
    }
    return listo(c)
  })
  app.get('/buscar', async (c) => c.json(await reportes.buscarTodo(de(c), texto(c))))
  app.get('/reportes', tecnico, async (c) => c.json(await reportes.verReporte(de(c),
    z.coerce.number().int().min(1).max(365).parse(c.req.query('dias') ?? 7), c.req.query('sucursal') === 'todas' ? null : de(c).usuario.sucursalId)))
  app.get('/inicio', async (c) => c.json(await consultas.verInicio(de(c))))
  app.get('/laboratorios', async (c) => c.json(await db.filas<Opcion>('SELECT id, nombre FROM laboratorio ORDER BY nombre')))

  app.get('/productos', async (c) => c.json(await productos.buscarProductos(de(c), texto(c))))
  app.get('/frecuentes', async (c) => c.json(await productos.frecuentes(de(c))))
  app.get('/productos/:id', async (c) => c.json(await productos.verProducto(de(c), num(c))))
  app.post('/productos', titular, async (c) => c.json(await productos.crearProducto(de(c), await cuerpo(c, E.Producto)), 201))
  app.put('/productos/:id', titular, async (c) => { await productos.guardarProducto(de(c), num(c), await cuerpo(c, E.Producto)); return listo(c) })
  app.post('/precios/simular', titular, async (c) => c.json(await productos.simularAumento(de(c), await cuerpo(c, E.Aumento))))
  app.post('/precios/aplicar', titular, async (c) => c.json(await productos.aplicarAumento(de(c), await cuerpo(c, E.Aumento))))

  app.get('/vencimientos', async (c) => c.json(await stock.lotesPorVencer(de(c))))
  app.post('/lotes/:id/apartar', tecnico, async (c) => { await stock.apartarLote(de(c), num(c), (await cuerpo(c, E.Apartar)).apartado); return listo(c) })
  app.post('/conteos', tecnico, async (c) => c.json(await stock.ajustarPorConteo(de(c), await cuerpo(c, E.Conteo))))
  app.post('/devoluciones', tecnico, async (c) => c.json(await stock.devolverLotes(de(c), await cuerpo(c, E.Devolucion))))

  app.post('/cotizar', async (c) => c.json(await ventas.cotizar(de(c), await cuerpo(c, E.Cotizacion))))
  app.get('/ventas', async (c) => c.json(await ventas.listarVentas(de(c))))
  app.post('/ventas', async (c) => c.json(await ventas.vender(de(c), await cuerpo(c, E.Venta)), 201))
  app.get('/ventas/:id', async (c) => c.json(await ventas.verVenta(de(c), num(c))))
  app.post('/ventas/:id/anular', tecnico, async (c) => { await ventas.anularVenta(de(c), num(c), (await cuerpo(c, E.Motivo)).motivo); return listo(c) })

  app.get('/cajas', async (c) => c.json(await turnos.listarCajas(de(c))))
  app.get('/turnos', async (c) => c.json(await turnos.listarTurnos(de(c))))
  app.get('/turnos/actual', async (c) => c.json(await turnos.turnoActual(de(c))))
  app.get('/turnos/:id', async (c) => c.json(await turnos.verTurno(de(c), num(c))))
  app.post('/turnos', async (c) => { const d = await cuerpo(c, E.AbrirTurno); return c.json(await turnos.abrirTurno(de(c), d.cajaId, d.fondo), 201) })
  app.post('/turnos/movimientos', async (c) => { await turnos.moverCaja(de(c), await cuerpo(c, E.MovimientoCaja)); return listo(c) })
  app.post('/turnos/cerrar', async (c) => c.json(await turnos.cerrarTurno(de(c), await cuerpo(c, E.CerrarTurno))))

  app.get('/clientes', async (c) => c.json(await clientes.listarClientes(de(c), texto(c))))
  app.get('/clientes/:id', async (c) => c.json(await clientes.verCliente(de(c), num(c))))
  app.post('/clientes', async (c) => c.json(await guardarCliente(c, null), 201))
  app.put('/clientes/:id', async (c) => c.json(await guardarCliente(c, num(c))))
  app.post('/clientes/:id/pagos', async (c) => { await clientes.cobrarCuenta(de(c), num(c), await cuerpo(c, E.PagoCliente)); return listo(c) })

  /** Quien atiende la caja puede cargar clientes, pero el límite de crédito lo decide un titular. */
  async function guardarCliente(c: Context<Entorno>, id: number | null) {
    const datos = await cuerpo(c, E.Cliente)
    if (de(c).usuario.rol !== 'titular') {
      const actual = id ? (await una<{ limiteCredito: number }>(db, 'SELECT limite_credito FROM cliente WHERE id = $1', [id]))?.limiteCredito ?? 0 : 0
      if (datos.limiteCredito !== actual) throw new ErrorNegocio('El límite de la cuenta lo cambia un titular.', 403, 'permiso')
    }
    return clientes.guardarCliente(de(c), id, datos)
  }

  app.get('/proveedores', async (c) => c.json(await proveedores.listarProveedores(de(c))))
  app.get('/proveedores/:id', tecnico, async (c) => c.json(await proveedores.verProveedor(de(c), num(c))))
  app.post('/proveedores', titular, async (c) => c.json(await proveedores.guardarProveedor(de(c), null, await cuerpo(c, E.Proveedor)), 201))
  app.put('/proveedores/:id', titular, async (c) => c.json(await proveedores.guardarProveedor(de(c), num(c), await cuerpo(c, E.Proveedor))))
  app.post('/proveedores/:id/pagos', titular, async (c) => { await proveedores.pagarProveedor(de(c), num(c), await cuerpo(c, E.PagoProveedor)); return listo(c) })

  app.get('/pedidos', async (c) => c.json(await pedidos.listarPedidos(de(c))))
  app.get('/pedidos/sugerencias', async (c) => c.json(await pedidos.sugerencias(de(c))))
  app.get('/pedidos/:id', async (c) => c.json(await pedidos.verPedido(de(c), num(c))))
  app.post('/faltantes', async (c) => { const d = await cuerpo(c, E.Faltante); return c.json(await pedidos.anotarFaltante(de(c), d.productoId, d.cantidad), 201) })
  app.post('/proveedores/:id/pedido-sugerido', tecnico, async (c) => c.json(await pedidos.armarPedidoSugerido(de(c), num(c)), 201))
  app.put('/pedidos/:id', tecnico, async (c) => { await pedidos.cambiarItems(de(c), num(c), (await cuerpo(c, E.ItemsPedido)).items); return listo(c) })
  app.post('/pedidos/:id/enviar', tecnico, async (c) => { await pedidos.enviarPedido(de(c), num(c)); return listo(c) })
  app.post('/pedidos/:id/cerrar', tecnico, async (c) => { await pedidos.cerrarPedido(de(c), num(c)); return listo(c) })
  app.post('/pedidos/:id/recibir', tecnico, async (c) => c.json(await pedidos.recibirPedido(de(c), num(c), await cuerpo(c, E.Recepcion))))

  app.get('/encargos', async (c) => c.json(await encargos.listarEncargos(de(c))))
  app.get('/encargos/:id', async (c) => c.json(await encargos.verEncargo(de(c), num(c))))
  app.post('/encargos', async (c) => c.json(await encargos.crearEncargo(de(c), await cuerpo(c, E.NuevoEncargo)), 201))
  app.post('/encargos/:id/preparar', async (c) => { await encargos.prepararEncargo(de(c), num(c)); return listo(c) })
  app.post('/encargos/:id/controlar', async (c) => c.json(await encargos.controlarEnvase(de(c), num(c), (await cuerpo(c, E.Controlar)).codigo)))
  app.post('/encargos/:id/cancelar', async (c) => { await encargos.cancelarEncargo(de(c), num(c)); return listo(c) })

  app.get('/tratamientos', async (c) => c.json(await tratamientos.listarTratamientos(de(c))))
  app.post('/tratamientos', async (c) => c.json(await tratamientos.seguirTratamiento(de(c), await cuerpo(c, E.NuevoTratamiento)), 201))
  app.post('/tratamientos/:id/avisado', async (c) => { await tratamientos.marcarAvisado(de(c), num(c)); return listo(c) })
  app.post('/tratamientos/:id/encargar', async (c) => c.json(await tratamientos.encargarTratamiento(de(c), num(c)), 201))
  app.post('/tratamientos/:id/dejar', async (c) => { await tratamientos.dejarDeSeguir(de(c), num(c)); return listo(c) })

  app.get('/transferencias', async (c) => c.json(await transferencias.listarTransferencias(de(c))))
  app.post('/transferencias', async (c) => c.json(await transferencias.pedirTransferencia(de(c), await cuerpo(c, E.NuevaTransferencia)), 201))
  app.post('/transferencias/:id/enviar', tecnico, async (c) => { await transferencias.enviarTransferencia(de(c), num(c)); return listo(c) })
  app.post('/transferencias/:id/recibir', tecnico, async (c) => { await transferencias.recibirTransferencia(de(c), num(c)); return listo(c) })
  app.post('/transferencias/:id/cancelar', tecnico, async (c) => { await transferencias.cancelarTransferencia(de(c), num(c)); return listo(c) })

  app.get('/promociones', async (c) => c.json(await promociones.listarPromociones(de(c))))
  app.post('/promociones', titular, async (c) => c.json(await promociones.crearPromocion(de(c), await cuerpo(c, E.NuevaPromocion)), 201))
  app.post('/promociones/:id/activar', titular, async (c) => { await promociones.activarPromocion(de(c), num(c), z.object({ activa: z.boolean() }).parse(await c.req.json()).activa); return listo(c) })

  app.get('/agenda', async (c) => c.json(await agenda.verAgenda(de(c), z.iso.date().parse(c.req.query('fecha')))))
  app.post('/citas', async (c) => c.json(await agenda.reservarCita(de(c), await cuerpo(c, E.NuevaCita)), 201))
  app.post('/citas/:id/atender', async (c) => { await agenda.atenderCita(de(c), num(c), (await cuerpo(c, E.Atender)).medio); return listo(c) })
  app.post('/citas/:id/ausente', async (c) => { await agenda.cerrarCita(de(c), num(c), 'ausente'); return listo(c) })
  app.post('/citas/:id/cancelar', async (c) => { await agenda.cerrarCita(de(c), num(c), 'cancelada'); return listo(c) })

  app.get('/planes', async (c) => c.json(await obras.listarPlanes(de(c))))
  app.put('/planes/:id', titular, async (c) => { await obras.guardarPlan(de(c), num(c), await cuerpo(c, E.Plan)); return listo(c) })
  app.get('/planes/:id/recetas', tecnico, async (c) => c.json(await obras.recetasDelPlan(de(c), num(c))))
  app.get('/presentaciones', tecnico, async (c) => c.json(await obras.listarPresentaciones(de(c))))
  app.get('/presentaciones/:id', tecnico, async (c) => c.json(await obras.verPresentacion(de(c), num(c))))
  app.post('/presentaciones', tecnico, async (c) => { const d = await cuerpo(c, E.NuevaPresentacion); return c.json(await obras.presentar(de(c), d.planId, d.recetas), 201) })
  app.post('/presentaciones/:id/cobrar', tecnico, async (c) => c.json(await obras.cobrarPresentacion(de(c), num(c), await cuerpo(c, E.CobroPresentacion))))

  app.get('/libros/:libro', tecnico, async (c) => c.json(await consultas.verLibro(de(c), z.enum(['recetario', 'control']).parse(c.req.param('libro')))))
  app.get('/configuracion', async (c) => c.json(await configuracion.leerConfiguracion(db)))
  app.put('/configuracion', titular, async (c) => { await configuracion.guardarConfiguracion(db, await cuerpo(c, E.Configuracion)); return listo(c) })

  // Lo que un titular carga una vez para que la farmacia pueda trabajar.
  app.get('/equipo', titular, async (c) => c.json(await equipo.listarEquipo(de(c))))
  app.post('/equipo', titular, async (c) => c.json(await equipo.agregarMiembro(de(c), await cuerpo(c, E.NuevoMiembro)), 201))
  app.put('/equipo/:id', titular, async (c) => { await equipo.cambiarMiembro(de(c), num(c), await cuerpo(c, E.CambiarMiembro), ejemplo); return listo(c) })
  app.post('/equipo/:id/clave', titular, async (c) => { await equipo.ponerClave(de(c), num(c), (await cuerpo(c, E.ClaveNueva)).clave, ejemplo); return listo(c) })
  app.post('/mi-clave', async (c) => {
    const { actual, clave } = await cuerpo(c, E.MiClave)
    const anotarFallo = contarIntentos(de(c).usuario.usuario, reloj())
    if (!(await equipo.cambiarMiClave(de(c), actual, clave, await huella(sesion.leer(c)!), ejemplo))) {
      anotarFallo()
      throw new ErrorNegocio('Tu clave actual no es esa.', 422, 'clave')
    }
    return listo(c)
  })
  app.post('/sucursales', titular, async (c) => c.json(await catalogos.agregarSucursal(de(c), await cuerpo(c, E.NuevaSucursal)), 201))
  app.post('/cajas', titular, async (c) => c.json(await catalogos.agregarCaja(de(c), (await cuerpo(c, E.Nombre)).nombre), 201))
  app.post('/laboratorios', titular, async (c) => c.json(await catalogos.agregarLaboratorio(de(c), (await cuerpo(c, E.Nombre)).nombre), 201))
  app.get('/servicios', async (c) => c.json(await agenda.listarServicios(de(c))))
  app.post('/servicios', titular, async (c) => c.json(await catalogos.agregarServicio(de(c), await cuerpo(c, E.NuevoServicio)), 201))
  app.post('/planes', titular, async (c) => c.json(await catalogos.agregarPlan(de(c), await cuerpo(c, E.NuevoPlan)), 201))

  return app
}
