/**
 * Lo único que el resto del servidor sabe de la base de datos.
 * Hay dos implementaciones: PostgreSQL (db-postgres.ts) y PGlite (db-pglite.ts), que es PostgreSQL compilado para
 * correr sin instalar nada. Las dos ejecutan el mismo SQL.
 */
import { ErrorNegocio } from './errores.ts'

export type Fila = Record<string, any>

export interface Consulta {
  filas<T = Fila>(sql: string, valores?: unknown[]): Promise<T[]>
}

export interface Db extends Consulta {
  /** Todo lo que pasa adentro se guarda junto, o no se guarda nada. */
  transaccion<T>(hacer: (tx: Consulta) => Promise<T>): Promise<T>
  ejecutar(sql: string): Promise<void>
  cerrar(): Promise<void>
}

/** codigo_barras → codigoBarras */
export function aCamello(fila: Fila): Fila {
  const salida: Fila = {}
  for (const clave in fila) salida[clave.replace(/_([a-z])/g, (_, l: string) => l.toUpperCase())] = fila[clave]
  return salida
}

/** Cómo leer los tipos de PostgreSQL: fechas como texto, enteros grandes y decimales como número. */
export const LECTORES: Record<number, (valor: string) => unknown> = {
  20: Number,
  1700: Number,
  1082: (v) => v,
  1184: (v) => new Date(v).toISOString(),
}

export async function una<T = Fila>(db: Consulta, sql: string, valores?: unknown[]): Promise<T | undefined> {
  return (await db.filas<T>(sql, valores))[0]
}

/** PostgreSQL avisa con el código 23505 cuando se repite un dato que tiene que ser único. */
export const esRepetido = (error: unknown): error is { code: string; constraint?: string } =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505'

/** Cambia el aviso general de dato repetido por uno que dice qué se repitió. */
export async function sinRepetir<T>(mensaje: string, hacer: () => Promise<T>): Promise<T> {
  try {
    return await hacer()
  } catch (error) {
    throw esRepetido(error) ? new ErrorNegocio(mensaje) : error
  }
}
