/** Lo que solo pasa con PostgreSQL de verdad. Se saltea si no está definida DATABASE_URL_PRUEBAS. */
import { expect, test } from 'vitest'
import { conectarPostgres } from '../src/servidor/db-postgres.ts'

const url = process.env.DATABASE_URL_PRUEBAS

test.runIf(url)('las conexiones no compilan las consultas, que son cortas', async () => {
  const db = conectarPostgres(url!)
  try {
    expect(await db.filas('SHOW jit')).toEqual([{ jit: 'off' }])
    await db.transaccion(async (tx) => { expect(await tx.filas('SHOW jit')).toEqual([{ jit: 'off' }]) })
  } finally {
    await db.cerrar()
  }
})
