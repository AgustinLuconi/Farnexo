import type { PGlite, Transaction } from '@electric-sql/pglite'
import { aCamello, LECTORES, type Consulta, type Db } from './db.ts'

const consulta = (base: PGlite | Transaction): Consulta => ({
  async filas<T>(sql: string, valores: unknown[] = []) {
    const { rows } = await base.query<Record<string, unknown>>(sql, valores, { parsers: LECTORES })
    return rows.map(aCamello) as T[]
  },
})

export function envolverPglite(base: PGlite): Db {
  return {
    ...consulta(base),
    transaccion: (hacer) => base.transaction((tx) => hacer(consulta(tx))) as ReturnType<typeof hacer>,
    async ejecutar(sql) { await base.exec(sql) },
    cerrar: () => base.close(),
  }
}
