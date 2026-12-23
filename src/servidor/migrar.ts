import type { Db } from './db.ts'

export interface Migracion { nombre: string; sql: string }

/** Aplica en orden las migraciones que falten. Cada una entra completa o no entra. */
export async function migrar(db: Db, migraciones: Migracion[]): Promise<string[]> {
  await db.ejecutar('CREATE TABLE IF NOT EXISTS migracion (nombre text PRIMARY KEY)')
  const hechas = new Set((await db.filas<{ nombre: string }>('SELECT nombre FROM migracion')).map((m) => m.nombre))
  const nuevas = migraciones.filter((m) => !hechas.has(m.nombre)).sort((a, b) => a.nombre.localeCompare(b.nombre))
  for (const m of nuevas) {
    if (!/^[\w.-]+$/.test(m.nombre)) throw new Error(`Nombre de migración inválido: ${m.nombre}`)
    await db.ejecutar(`BEGIN;\n${m.sql}\nINSERT INTO migracion VALUES ('${m.nombre}');\nCOMMIT;`)
  }
  return nuevas.map((m) => m.nombre)
}
