/** Las personas que usan la aplicación: la primera, que crea la farmacia, y las que suma después. */
import type { z } from 'zod'
import type { CambiarMiembro, Instalar, NuevoMiembro } from '../../compartido/esquemas.ts'
import type { Miembro } from '../../compartido/tipos.ts'
import { cifrarClave, claveCorrecta } from '../claves.ts'
import { enTransaccion, type Contexto } from '../contexto.ts'
import { USUARIOS_EJEMPLO } from '../datos/usuarios.ts'
import { sinRepetir, una, type Consulta, type Db } from '../db.ts'
import { encontrado, ErrorNegocio } from '../errores.ts'

/** Deja una base vacía lista para abrir la caja: sucursal, caja, configuración y titular. */
export async function instalar(db: Db, d: z.infer<typeof Instalar>): Promise<{ id: number; sucursalId: number }> {
  const hash = await cifrarClave(d.clave)
  return db.transaccion(async (tx) => {
    // Si dos personas la crean a la vez, la segunda espera acá y encuentra la farmacia hecha.
    await tx.filas('LOCK TABLE usuario IN EXCLUSIVE MODE')
    if (await una(tx, 'SELECT 1 FROM usuario LIMIT 1')) throw new ErrorNegocio('Esta farmacia ya está creada. Ingresá con tu usuario.')
    await tx.filas('UPDATE sucursal SET nombre = $1 WHERE id = 1', [d.sucursal])
    await tx.filas(`INSERT INTO caja (nombre, sucursal_id) VALUES ('Caja 1', 1)`)
    await tx.filas('INSERT INTO configuracion (id, dias_aviso_vencimiento, dias_promedio, monto_identificar, puntos_pct) VALUES (1, 90, 30, 1000000000, 0)')
    return (await una<{ id: number; sucursalId: number }>(tx,
      `INSERT INTO usuario (nombre, usuario, clave_hash, rol, sucursal_id) VALUES ($1, $2, $3, 'titular', 1) RETURNING id, sucursal_id`, [d.nombre, d.usuario, hash]))!
  })
}

export const listarEquipo = (ctx: Contexto) => ctx.db.filas<Miembro>(
  `SELECT u.id, u.nombre, u.usuario, u.rol, u.activo, u.sucursal_id, s.nombre AS sucursal
   FROM usuario u JOIN sucursal s ON s.id = u.sucursal_id ORDER BY u.activo DESC, u.nombre`)

const controlarSucursal = async (db: Consulta, id: number) => encontrado(await una(db, 'SELECT id FROM sucursal WHERE id = $1', [id]), 'la sucursal')

export async function agregarMiembro(ctx: Contexto, d: z.infer<typeof NuevoMiembro>): Promise<{ id: number }> {
  await controlarSucursal(ctx.db, d.sucursalId)
  const hash = await cifrarClave(d.clave)
  return sinRepetir(`Ya hay alguien con el usuario «${d.usuario}».`, async () => (await una<{ id: number }>(ctx.db,
    'INSERT INTO usuario (nombre, usuario, clave_hash, rol, sucursal_id) VALUES ($1, $2, $3, $4, $5) RETURNING id', [d.nombre, d.usuario, hash, d.rol, d.sucursalId]))!)
}

export function cambiarMiembro(ctx: Contexto, id: number, d: z.infer<typeof CambiarMiembro>, ejemplo: boolean) {
  return enTransaccion(ctx, async ({ db, usuario }) => {
    // Se bloquean los titulares, y así dos que se sacan el permiso a la vez no dejan la farmacia sin ninguno.
    const titulares = await db.filas<{ id: number }>(`SELECT id FROM usuario WHERE rol = 'titular' AND activo ORDER BY id FOR NO KEY UPDATE`)
    if (!titulares.some((t) => t.id === usuario.id)) throw new ErrorNegocio('Tu usuario ya no es titular.', 403, 'permiso')
    const actual = await buscar(db, id, ejemplo)
    if (id === usuario.id && (d.rol !== 'titular' || !d.activo)) throw new ErrorNegocio('No te podés sacar el permiso a vos. Pedíselo a otro titular.')
    if (actual.activo && !d.activo && (await una(db, 'SELECT 1 FROM turno WHERE usuario_id = $1 AND cerrado IS NULL', [id]))) {
      throw new ErrorNegocio(`${actual.nombre} tiene la caja abierta. Tiene que cerrarla antes.`)
    }
    await controlarSucursal(db, d.sucursalId)
    await db.filas('UPDATE usuario SET nombre = $2, rol = $3, sucursal_id = $4, activo = $5 WHERE id = $1', [id, d.nombre, d.rol, d.sucursalId, d.activo])
    if (!d.activo) await db.filas('DELETE FROM sesion WHERE usuario_id = $1', [id])
  })
}

/** Le pone una clave nueva a otra persona y la saca de donde haya entrado. */
export async function ponerClave(ctx: Contexto, id: number, clave: string, ejemplo: boolean) {
  await buscar(ctx.db, id, ejemplo)
  if (id === ctx.usuario.id) throw new ErrorNegocio('Tu clave se cambia en Mi cuenta.')
  const hash = await cifrarClave(clave)
  await enTransaccion(ctx, async ({ db }) => {
    await db.filas('UPDATE usuario SET clave_hash = $2 WHERE id = $1', [id, hash])
    await db.filas('DELETE FROM sesion WHERE usuario_id = $1', [id])
  })
}

/** Devuelve false si la clave actual no es esa. Las demás sesiones de la persona se cierran. */
export async function cambiarMiClave(ctx: Contexto, actual: string, clave: string, sesionActual: string, ejemplo: boolean): Promise<boolean> {
  const id = ctx.usuario.id
  await buscar(ctx.db, id, ejemplo)
  const { claveHash } = (await una<{ claveHash: string }>(ctx.db, 'SELECT clave_hash FROM usuario WHERE id = $1', [id]))!
  if (!(await claveCorrecta(actual, claveHash))) return false
  const hash = await cifrarClave(clave)
  await enTransaccion(ctx, async ({ db }) => {
    await db.filas('UPDATE usuario SET clave_hash = $2 WHERE id = $1', [id, hash])
    await db.filas('DELETE FROM sesion WHERE usuario_id = $1 AND token_hash <> $2', [id, sesionActual])
  })
  return true
}

/** En la demo cualquiera entra como titular: los accesos de prueba no se tocan, para no dejar afuera al que sigue. */
async function buscar(db: Consulta, id: number, ejemplo: boolean) {
  const persona = encontrado(await una<{ nombre: string; usuario: string; activo: boolean }>(db, 'SELECT nombre, usuario, activo FROM usuario WHERE id = $1', [id]), 'esa persona')
  if (ejemplo && USUARIOS_EJEMPLO.some((u) => u.usuario === persona.usuario)) throw new ErrorNegocio('En la demo, los usuarios de prueba no se pueden cambiar.', 403, 'permiso')
  return persona
}
