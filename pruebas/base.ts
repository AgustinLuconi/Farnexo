/** Base vacía para cada archivo de pruebas. Con DATABASE_URL_PRUEBAS usa PostgreSQL; si no, PGlite en memoria. */
import { PGlite } from '@electric-sql/pglite'
import type { Hono } from 'hono'
import { crearApp } from '../src/servidor/app.ts'
import { CLAVE_EJEMPLO } from '../src/servidor/datos/usuarios.ts'
import { envolverPglite } from '../src/servidor/db-pglite.ts'
import { conectarPostgres } from '../src/servidor/db-postgres.ts'
import type { Db } from '../src/servidor/db.ts'
import { migrar } from '../src/servidor/migrar.ts'
import { leerMigraciones } from '../src/servidor/preparar.ts'

export async function baseDePrueba(): Promise<Db> {
  const url = process.env.DATABASE_URL_PRUEBAS
  const db = url ? conectarPostgres(url) : envolverPglite(await PGlite.create())
  if (url) await db.ejecutar('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
  await migrar(db, await leerMigraciones())
  return db
}

export interface Respuesta { estado: number; datos: any }
export type Cliente = (metodo: string, ruta: string, cuerpo?: unknown) => Promise<Respuesta>

/** Una persona usando la API con su propia sesión. */
export async function ingresar(db: Db, usuario: string, reloj?: () => Date): Promise<Cliente> {
  let token: string | undefined
  const app = crearApp({ db, reloj, sesion: { leer: () => token, guardar: (_, t) => { token = t }, borrar: () => { token = undefined } } }) as unknown as Hono
  const pedir: Cliente = async (metodo, ruta, cuerpo) => {
    const r = await app.request(`/api${ruta}`, {
      method: metodo,
      headers: metodo === 'GET' ? {} : { 'content-type': 'application/json' },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    })
    return { estado: r.status, datos: await r.json() }
  }
  if (usuario) await pedir('POST', '/ingresar', { usuario, clave: CLAVE_EJEMPLO })
  return pedir
}
