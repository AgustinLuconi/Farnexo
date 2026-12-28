import pg from 'pg'
import { aCamello, LECTORES, type Consulta, type Db } from './db.ts'

for (const [oid, leer] of Object.entries(LECTORES)) pg.types.setTypeParser(Number(oid), leer)

const consulta = (cliente: pg.Pool | pg.PoolClient): Consulta => ({
  async filas<T>(sql: string, valores: unknown[] = []) {
    return (await cliente.query(sql, valores)).rows.map(aCamello) as T[]
  },
})

export function conectarPostgres(url: string): Db {
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    // PostgreSQL compila (JIT) las consultas que cree caras. Las de acá son cortas: compilar la de cada venta tardaba
    // 30 ms y correrla, menos de 1.
    onConnect: async (cliente) => { await cliente.query('SET jit = off') },
  })
  pool.on('error', (e) => console.error('Se cortó una conexión con la base:', e.message))
  /** Si dos transacciones se esperan una a la otra, PostgreSQL corta una sin guardar nada: esa se intenta de nuevo. */
  async function transaccion<T>(hacer: (tx: Consulta) => Promise<T>, intento = 1): Promise<T> {
    const cliente = await pool.connect()
    try {
      await cliente.query('BEGIN')
      const resultado = await hacer(consulta(cliente))
      await cliente.query('COMMIT')
      return resultado
    } catch (error) {
      await cliente.query('ROLLBACK').catch(() => {})
      if (!((error as { code?: string }).code === '40P01' && intento < 4)) throw error
    } finally {
      cliente.release()
    }
    return transaccion(hacer, intento + 1)
  }
  return {
    ...consulta(pool),
    transaccion: (hacer) => transaccion(hacer),
    async ejecutar(sql) { await pool.query(sql) },
    cerrar: () => pool.end(),
  }
}
