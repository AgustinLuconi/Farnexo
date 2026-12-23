/** Elige la base según DATABASE_URL y la deja con las migraciones al día. */
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from './db.ts'
import { migrar } from './migrar.ts'

const CARPETA = join(import.meta.dirname, '../../migraciones')

export async function leerMigraciones() {
  const archivos = (await readdir(CARPETA)).filter((n) => n.endsWith('.sql'))
  return Promise.all(archivos.map(async (nombre) => ({ nombre, sql: await readFile(join(CARPETA, nombre), 'utf8') })))
}

export async function conectar(url = process.env.DATABASE_URL): Promise<Db> {
  if (url) return (await import('./db-postgres.ts')).conectarPostgres(url)
  if (process.env.NODE_ENV === 'production') throw new Error('Falta DATABASE_URL: en producción hace falta una base PostgreSQL.')
  console.log('Sin DATABASE_URL: uso PostgreSQL embebido (PGlite) en la carpeta datos/.')
  const { PGlite } = await import('@electric-sql/pglite')
  const { envolverPglite } = await import('./db-pglite.ts')
  return envolverPglite(await PGlite.create(join(import.meta.dirname, '../../datos')))
}

export async function preparar(): Promise<Db> {
  const db = await conectar()
  const nuevas = await migrar(db, await leerMigraciones())
  if (nuevas.length) console.log('Migraciones aplicadas:', nuevas.join(', '))
  return db
}
