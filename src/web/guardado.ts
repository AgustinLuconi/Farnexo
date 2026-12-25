/**
 * Guarda la base de la demo en este navegador (IndexedDB), para que nada se pierda al cerrar.
 * La base corre en memoria: después de cada cambio se copia entera, tabla por tabla, como JSON.
 * Al abrir, se crean las tablas con las migraciones y se vuelven a cargar esas copias.
 */
import type { Consulta, Db } from '../servidor/db.ts'

const BASE = 'farnexo', CAJON = 'datos', CLAVE = 'copia', FORMATO = 1, SESION = 'farnexo.sesion'

// ---------- Estado, para que la franja de arriba diga siempre la verdad ----------
export type EstadoGuardado = 'abriendo' | 'guardado' | 'guardando' | 'sinLugar' | 'otraPestana' | 'danado'
let estado: EstadoGuardado = 'abriendo'
const oyentes = new Set<() => void>()
const poner = (nuevo: EstadoGuardado) => { if (nuevo !== estado) { estado = nuevo; oyentes.forEach((f) => f()); } }
export const escucharGuardado = (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f) } }
export const estadoGuardado = () => estado

// ---------- IndexedDB ----------
const esperar = <T,>(pedido: IDBRequest<T>) => new Promise<T>((bien, mal) => {
  pedido.onsuccess = () => bien(pedido.result)
  pedido.onerror = () => mal(pedido.error)
})
let conexion: Promise<IDBDatabase> | undefined
const cajon = async (modo: IDBTransactionMode) => {
  conexion ??= (() => {
    const pedido = indexedDB.open(BASE, 1)
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(CAJON)
    return esperar(pedido)
  })()
  return (await conexion).transaction(CAJON, modo)
}
const leerCopia = async (): Promise<Copia | undefined> => esperar((await cajon('readonly')).objectStore(CAJON).get(CLAVE))
const escribir = async (cambio: (c: IDBObjectStore) => void) => {
  const t = await cajon('readwrite')
  const listo = new Promise<void>((bien, mal) => { t.oncomplete = () => bien(); t.onerror = t.onabort = () => mal(t.error); })
  cambio(t.objectStore(CAJON))
  await listo
}

// Una sola pestaña guarda. Si hubiera dos, la última pisaría lo que hizo la otra.
const pedirTurno = () => new Promise<boolean>((resolver) => {
  if (!navigator.locks) return resolver(true)
  navigator.locks.request(BASE, { ifAvailable: true }, (turno) => {
    resolver(turno !== null)
    return turno ? new Promise(() => {}) : undefined
  }).catch(() => resolver(true))
})

// ---------- Copiar y recuperar ----------
interface Copia { formato: number; fecha: string; migraciones: string[]; tablas: Record<string, string>; secuencias: { nombre: string; valor: string }[] }

const comillas = (nombre: string) => `"${nombre.replaceAll('"', '""')}"`
const tablas = (q: Consulta) => q.filas<{ tabla: string; columnas: string }>(
  `SELECT c.relname AS tabla,
          string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) FILTER (WHERE a.attgenerated = '') AS columnas
   FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
   WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname <> 'migracion'
   GROUP BY c.relname ORDER BY c.relname`)

const copiar = (db: Db) => db.transaccion(async (q) => {
  const copia: Copia = { formato: FORMATO, fecha: new Date().toISOString(), tablas: {}, secuencias: [],
    migraciones: (await q.filas<{ nombre: string }>('SELECT nombre FROM migracion ORDER BY nombre')).map((m) => m.nombre) }
  for (const { tabla } of await tablas(q))
    copia.tablas[tabla] = (await q.filas<{ filas: string }>(`SELECT coalesce(json_agg(t), '[]')::text AS filas FROM ${comillas(tabla)} t`))[0]!.filas
  copia.secuencias = await q.filas(
    `SELECT sequencename::text AS nombre, last_value::text AS valor FROM pg_sequences
     WHERE schemaname = 'public' AND last_value IS NOT NULL`)
  return copia
})

const recuperar = (db: Db, copia: Copia) => db.transaccion(async (q) => {
  const actuales = await tablas(q)
  // Sin disparadores: los libros no dejan modificar y las claves ajenas dependen del orden de carga.
  await q.filas('SET LOCAL session_replication_role = replica')
  await q.filas(`TRUNCATE ${actuales.map((t) => comillas(t.tabla)).join(', ')} CASCADE`)
  for (const { tabla, columnas } of actuales) {
    const filas = copia.tablas[tabla]
    if (filas && filas !== '[]')
      await q.filas(
        `INSERT INTO ${comillas(tabla)} (${columnas}) OVERRIDING SYSTEM VALUE
         SELECT ${columnas} FROM json_populate_recordset(NULL::${comillas(tabla)}, $1::text::json)`, [filas])
  }
  for (const { nombre, valor } of copia.secuencias)
    await q.filas(`SELECT setval(format('public.%I', $1::text)::regclass, $2::text::bigint)`, [nombre, valor])
})

// ---------- Lo que usa la app ----------
let db: Db, puede = false, reloj: ReturnType<typeof setTimeout> | undefined, enCurso = Promise.resolve()

// Devuelve true si recuperó los datos de la última vez.
export async function abrirGuardado(base: Db, migraciones: string[]): Promise<boolean> {
  db = base
  if (!await pedirTurno()) { poner('otraPestana'); return false; }
  let copia: Copia | undefined
  try { copia = await leerCopia(); } catch (e) { console.warn('Sin lugar para guardar', e); poner('sinLugar'); return false; }
  puede = true
  if (!copia) return false
  try {
    if (copia.formato !== FORMATO || copia.migraciones.join() !== migraciones.join()) throw new Error('La copia es de otra versión')
    await recuperar(db, copia)
    poner('guardado')
    return true
  } catch (e) {
    console.warn('No se pudo recuperar la copia', e)
    puede = false // no pisar lo guardado: solo se borra si la persona elige reiniciar
    poner('danado')
    return false
  }
}

export function guardarAhora() {
  clearTimeout(reloj); reloj = undefined
  if (!puede) return enCurso
  poner('guardando')
  return enCurso = enCurso.then(async () => {
    try {
      const copia = await copiar(db)
      await escribir((c) => c.put(copia, CLAVE))
      if (!reloj) poner('guardado')
    } catch (e) { console.warn('No se pudo guardar', e); poner('sinLugar'); }
  })
}
export function guardarPronto() {
  if (!puede) return
  poner('guardando')
  clearTimeout(reloj)
  reloj = setTimeout(guardarAhora, 250)
}
// Si la persona cambia de app en el celular, no esperar.
document.addEventListener('visibilitychange', () => { if (document.hidden && reloj) guardarAhora(); })

export async function borrarGuardado() {
  clearTimeout(reloj); reloj = undefined
  await enCurso
  if (estado === 'otraPestana') return sesionGuardada.borrar()
  try { await escribir((c) => c.delete(CLAVE)); puede = true; } catch { /* sinLugar: no hay nada que borrar */ }
  sesionGuardada.borrar()
}

// La sesión también sigue abierta al volver. Una pestaña que no guarda usa solo la suya, en memoria.
let enMemoria: string | undefined
export const sesionGuardada = {
  leer(): string | undefined { try { return enMemoria ?? (puede ? localStorage.getItem(SESION) ?? undefined : undefined); } catch { return undefined; } },
  guardar(_: unknown, valor: string) { enMemoria = valor; try { if (puede) localStorage.setItem(SESION, valor); } catch { /* queda en memoria */ } },
  borrar() { enMemoria = undefined; try { if (puede) localStorage.removeItem(SESION); } catch { /* nada */ } },
}
